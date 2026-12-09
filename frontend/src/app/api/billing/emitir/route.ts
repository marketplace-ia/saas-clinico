import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  FactuplanAdapter,
  InvoicePayload,
} from "@/lib/billing/FactuplanAdapter";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabase = createClient(supabaseUrl, supabaseServiceKey);

export async function POST(request: Request) {
  try {
    // 1. Validar sesión
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const token = authHeader.replace("Bearer ", "").trim();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json({ error: "Sesión inválida" }, { status: 401 });
    }

    // 2. Identificar si quien llama es Equipo Administrativo activo o titular directo
    const { data: staff } = await supabase
      .from("perfil_secretaria")
      .select("medico_id, psicologo_id, estado")
      .eq("id", user.id)
      .eq("estado", "activo")
      .maybeSingle();

    const body = await request.json();
    const { pago_id, recaudacion_id, cita_id } = body as {
      pago_id?: string;
      recaudacion_id?: string;
      cita_id?: string;
    };

    if (!pago_id && !recaudacion_id && !cita_id) {
      return NextResponse.json(
        { error: "Se requiere pago_id, recaudacion_id o cita_id." },
        { status: 400 },
      );
    }

    // 3. Resolver registro en public.pagos
    let pago: Record<string, unknown> | null = null;

    if (pago_id) {
      const { data: pagoDirecto } = await supabase
        .from("pagos")
        .select("*")
        .eq("id", pago_id)
        .maybeSingle();

      if (pagoDirecto) pago = pagoDirecto;
    }

    let citaIdObjetivo = cita_id || null;

    if (!pago && (recaudacion_id || pago_id)) {
      const idRecBusqueda = recaudacion_id || pago_id;
      const { data: rec } = await supabase
        .from("recaudacion_pacientes")
        .select("id, cita_id, medico_id, psicologo_id")
        .eq("id", idRecBusqueda)
        .maybeSingle();

      if (rec?.cita_id) {
        citaIdObjetivo = rec.cita_id;
      }
    }

    if (!pago && citaIdObjetivo) {
      const { data: pagoPorCita } = await supabase
        .from("pagos")
        .select("*")
        .eq("entidad_tipo", "cita")
        .eq("entidad_id", citaIdObjetivo)
        .order("fecha_creacion", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (pagoPorCita) pago = pagoPorCita;
    }

    if (!pago) {
      return NextResponse.json(
        {
          error:
            "No se encontró el registro financiero asociado a este pago en la tabla de pagos.",
        },
        { status: 404 },
      );
    }

    const pagoMedicoId = (pago.medico_id as string | null) || null;
    const pagoPsicologoId = (pago.psicologo_id as string | null) || null;
    const esMedico = Boolean(pagoMedicoId && !pagoPsicologoId);
    const titularId = esMedico ? pagoMedicoId : pagoPsicologoId;

    if (!titularId) {
      return NextResponse.json(
        { error: "El pago no tiene un profesional titular asociado." },
        { status: 400 },
      );
    }

    // 4. Autorización estricta (titular directo o Equipo Administrativo activo asignado a ese titular)
    const autorizadoComoTitular = titularId === user.id;
    const autorizadoComoEquipo = Boolean(
      staff &&
      ((esMedico && staff.medico_id === titularId && !staff.psicologo_id) ||
        (!esMedico && staff.psicologo_id === titularId && !staff.medico_id)),
    );

    if (!autorizadoComoTitular && !autorizadoComoEquipo) {
      return NextResponse.json(
        { error: "Pago no autorizado para tu consultorio." },
        { status: 403 },
      );
    }

    if (pago.estado !== "confirmado") {
      return NextResponse.json(
        { error: "El pago debe estar confirmado para emitir la factura." },
        { status: 400 },
      );
    }

    // 5. Evitar doble emisión al SRI
    const { data: facturaPrevia } = await supabase
      .from("facturas_electronicas")
      .select("id, estado_sri")
      .eq("pago_id", pago.id as string)
      .not("estado_sri", "in", "(rechazada,anulada)")
      .maybeSingle();

    if (facturaPrevia) {
      return NextResponse.json(
        {
          error: `Ya existe una factura registrada (${facturaPrevia.estado_sri}) para este pago.`,
        },
        { status: 409 },
      );
    }

    // 6. Cargar perfil tributario y configuración de facturación según tipo de titular
    const tablaTributario = esMedico
      ? "perfil_tributario_medico"
      : "perfil_tributario_psicologo";
    const tablaConfig = esMedico
      ? "configuracion_facturacion_medico"
      : "configuracion_facturacion_psicologo";
    const colTitular = esMedico ? "medico_id" : "psicologo_id";

    const [
      { data: tributario, error: errTrib },
      { data: configuracion, error: errConf },
    ] = await Promise.all([
      supabase
        .from(tablaTributario)
        .select("*")
        .eq(colTitular, titularId)
        .maybeSingle(),
      supabase
        .from(tablaConfig)
        .select("*")
        .eq(colTitular, titularId)
        .maybeSingle(),
    ]);

    if (errTrib || errConf || !tributario || !configuracion) {
      return NextResponse.json(
        {
          error:
            "El profesional titular aún no tiene completo su perfil tributario y de facturación SRI.",
        },
        { status: 400 },
      );
    }

    const { data: paciente } = pago.usuario_id
      ? await supabase
          .from("roles_usuarios")
          .select("*")
          .eq("id", pago.usuario_id)
          .maybeSingle()
      : { data: null };

    // 7. Regla legal SRI Ecuador (>= $50 no permite Consumidor Final)
    const identificacionReal = paciente?.identificacion || "9999999999";
    const tipoReal = paciente?.tipo_identificacion || "consumidor_final";
    const razonSocialReal = paciente?.nombre || "Consumidor Final";
    const montoNumerico = Number(pago.monto);

    if (
      (tipoReal === "consumidor_final" ||
        identificacionReal === "9999999999") &&
      montoNumerico >= 50
    ) {
      return NextResponse.json(
        {
          error:
            "Normativa SRI: Operaciones de $50 USD o más requieren obligatoriamente Cédula o RUC del adquirente. Pide al paciente que actualice su perfil clínico.",
        },
        { status: 400 },
      );
    }

    const conceptoFactura =
      pago.entidad_tipo === "cita"
        ? esMedico
          ? "Consulta Médica"
          : "Consulta Psicológica"
        : pago.entidad_tipo === "taller"
          ? "Inscripción Taller"
          : "Servicio Profesional";

    const pacienteSeguro = (paciente || {}) as Record<string, unknown>;
    const direccionPaciente =
      typeof pacienteSeguro.direccion === "string"
        ? pacienteSeguro.direccion
        : "S/D";

    const payload: InvoicePayload = {
      referencia_interna: String(pago.referencia_unica || pago.id),
      emisor: {
        psicologo_id: titularId,
        provider_customer_id: tributario.ruc,
        establecimiento: configuracion.establecimiento,
        punto_emision: configuracion.punto_emision,
      },
      receptor: {
        identificacion: identificacionReal,
        tipo_identificacion: tipoReal as "cedula" | "ruc" | "pasaporte",
        razon_social: razonSocialReal,
        direccion: direccionPaciente,
        correo: paciente?.correo || "",
      },
      detalles: [
        {
          codigo: esMedico ? "SRV-MED-01" : "SRV-PSI-01",
          descripcion: conceptoFactura,
          cantidad: 1,
          precio_unitario: montoNumerico,
          descuento: 0,
          impuestos: "IVA_0",
        },
      ],
      pagos: [
        {
          forma_pago: "transferencia",
          total: montoNumerico,
        },
      ],
    };

    // 8. Transmitir al proveedor SRI
    const provider = new FactuplanAdapter("mock_api_key_sandbox", "testing");
    const idempotencyKey = `inv_create_${String(pago.id)}`;
    const resultado = await provider.submitInvoice(payload, idempotencyKey);

    if (!resultado.exito) {
      return NextResponse.json(
        {
          error: "El proveedor rechazó la solicitud inicial",
          detalles: resultado.errores,
        },
        { status: 502 },
      );
    }

    const facturaGeneradaId = crypto.randomUUID();

    const { error: dbError } = await supabase
      .from("facturas_electronicas")
      .insert({
        id: facturaGeneradaId,
        medico_id: esMedico ? titularId : null,
        psicologo_id: esMedico ? null : titularId,
        pago_id: pago.id,
        usuario_id: pago.usuario_id || null,
        referencia_interna: String(pago.referencia_unica || pago.id),
        factura_id_proveedor: resultado.factura_id_proveedor,
        estado_sri: resultado.estado_sri,
        datos_emisor_snapshot: tributario,
        datos_receptor_snapshot: payload.receptor,
        detalles_snapshot: payload.detalles,
      });

    if (dbError) {
      throw new Error(
        `Error BD guardando la factura electrónica: ${dbError.message}`,
      );
    }

    return NextResponse.json({
      mensaje: "Documento enviado al proveedor correctamente.",
      estado: resultado.estado_sri,
    });
  } catch (error: unknown) {
    const msgError =
      error instanceof Error ? error.message : "Error desconocido";
    console.error("[Billing API] Error detallado:", error);
    return NextResponse.json(
      { error: msgError, detalles_completos: String(error) },
      { status: 500 },
    );
  }
}
