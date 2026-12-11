import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { decryptSecret } from "@/lib/billing/sriCrypto";
import { construirFacturaXmlV210 } from "@/lib/billing/sriXml";
import { firmarXmlXadesBes } from "@/lib/billing/sriSigner";
import { enviarYAutorizarSRI } from "@/lib/billing/sriSoapClient";

const CORREOS_DEMO = new Set([
  "demo@clinesfera.com",
  "demo-medico@clinesfera.com",
]);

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

    if (authError || !user || !user.email) {
      return NextResponse.json({ error: "Sesión inválida" }, { status: 401 });
    }

    if (CORREOS_DEMO.has(user.email.toLowerCase())) {
      return NextResponse.json(
        {
          error:
            "Cuenta de Tour Interactivo en modo solo lectura. No se emiten facturas al SRI desde cuentas demo.",
        },
        { status: 403 },
      );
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
    const rolTitular = esMedico ? "medico" : "psicologo";

    if (!titularId) {
      return NextResponse.json(
        { error: "El pago no tiene un profesional titular asociado." },
        { status: 400 },
      );
    }

    // 4. Autorización estricta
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

    // 6. Cargar perfil tributario, configuración y firma electrónica cifrada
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
      { data: firmaSri, error: errFirma },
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
      supabase
        .from("firmas_sri")
        .select("ruta_firma, password_cifrado, fecha_caducidad")
        .eq("user_id", titularId)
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

    if (errFirma || !firmaSri || configuracion.estado_firma !== "activa") {
      return NextResponse.json(
        {
          error:
            "No hay una firma electrónica (.p12) activa en la bóveda. Súbela en Configuración SRI antes de facturar.",
        },
        { status: 400 },
      );
    }

    // 7. Datos del paciente y regla legal SRI (>= $50 no permite Consumidor Final)
    const { data: paciente } = pago.usuario_id
      ? await supabase
          .from("roles_usuarios")
          .select("*")
          .eq("id", pago.usuario_id)
          .maybeSingle()
      : { data: null };

    const identificacionReal = paciente?.identificacion || "9999999999999";
    const tipoReal =
      (paciente?.tipo_identificacion as
        | "ruc"
        | "cedula"
        | "pasaporte"
        | "consumidor_final") || "consumidor_final";
    const razonSocialReal = paciente?.nombre || "CONSUMIDOR FINAL";
    const montoNumerico = Number(pago.monto);

    if (
      (tipoReal === "consumidor_final" ||
        identificacionReal === "9999999999999" ||
        identificacionReal === "9999999999") &&
      montoNumerico >= 50
    ) {
      return NextResponse.json(
        {
          error:
            "Normativa SRI: Operaciones de $50 USD o más requieren obligatoriamente Cédula o RUC del adquirente.",
        },
        { status: 400 },
      );
    }

    // 8. Descargar .p12 de la bóveda privada y descifrar contraseña
    const { data: p12Blob, error: downloadError } = await supabase.storage
      .from("firmas_sri")
      .download(firmaSri.ruta_firma);

    if (downloadError || !p12Blob) {
      throw new Error(
        `No se pudo recuperar el archivo .p12 de la bóveda: ${downloadError?.message || "archivo no encontrado"}`,
      );
    }

    const p12Buffer = Buffer.from(await p12Blob.arrayBuffer());
    const passwordFirma = decryptSecret(firmaSri.password_cifrado);

    // 9. Obtener siguiente secuencial atómico de 9 dígitos
    const { data: secuencial9, error: seqError } = await supabase.rpc(
      "obtener_siguiente_secuencial_sri",
      { p_user_id: titularId, p_rol: rolTitular },
    );

    if (seqError || !secuencial9) {
      throw new Error(
        `Error generando secuencial SRI: ${seqError?.message || "valor nulo"}`,
      );
    }

    const ambienteSri: "testing" | "production" =
      configuracion.ambiente === "production" ? "production" : "testing";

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
      typeof pacienteSeguro.direccion === "string" &&
      pacienteSeguro.direccion.trim()
        ? pacienteSeguro.direccion.trim()
        : "S/D";

    // 10. Construir XML v2.1.0, firmar XAdES-BES y enviar al SRI vía SOAP
    const { xml, claveAcceso, secuencialCompleto } = construirFacturaXmlV210({
      emisor: {
        ruc: tributario.ruc,
        razonSocial: tributario.razon_social,
        nombreComercial: tributario.nombre_comercial,
        direccionMatriz: tributario.direccion_matriz,
        obligadoContabilidad: Boolean(tributario.obligado_contabilidad),
        regimenTributario: tributario.regimen_tributario || "GENERAL",
        establecimiento: configuracion.establecimiento || "001",
        puntoEmision: configuracion.punto_emision || "001",
        secuencial: String(secuencial9),
        ambiente: ambienteSri,
      },
      receptor: {
        tipoIdentificacion: tipoReal,
        identificacion: identificacionReal,
        razonSocial: razonSocialReal,
        direccion: direccionPaciente,
        correo: paciente?.correo || "",
      },
      detalles: [
        {
          codigo: esMedico ? "SRV-MED-01" : "SRV-PSI-01",
          descripcion: conceptoFactura,
          cantidad: 1,
          precioUnitario: montoNumerico,
          descuento: 0,
        },
      ],
      formaPagoCodigo: "20",
    });

    const xmlFirmado = firmarXmlXadesBes(xml, p12Buffer, passwordFirma);

    const resultadoSri = await enviarYAutorizarSRI({
      xmlFirmado,
      claveAcceso,
      ambiente: ambienteSri,
    });

    // 11. Guardar XML firmado/autorizado en Storage privado
    const xmlRuta = `${rolTitular}/${titularId}/${claveAcceso}.xml`;
    const xmlGuardar = resultadoSri.xmlAutorizado || xmlFirmado;
    const { error: xmlUploadErr } = await supabase.storage
      .from("facturas_sri")
      .upload(xmlRuta, Buffer.from(xmlGuardar, "utf8"), {
        contentType: "application/xml",
        upsert: true,
      });

    // 12. Registrar resultado en public.facturas_electronicas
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
        factura_id_proveedor: `SRI-NATIVO-${claveAcceso}`,
        secuencial_tributario: secuencialCompleto,
        clave_acceso: claveAcceso,
        estado_sri: resultadoSri.estadoSri,
        xml_url: xmlUploadErr ? null : xmlRuta,
        errores_proveedor:
          resultadoSri.mensajes.length > 0
            ? { mensajes: resultadoSri.mensajes }
            : null,
        fecha_emision: new Date().toISOString(),
        datos_emisor_snapshot: tributario,
        datos_receptor_snapshot: {
          identificacion: identificacionReal,
          tipo_identificacion: tipoReal,
          razon_social: razonSocialReal,
          direccion: direccionPaciente,
          correo: paciente?.correo || "",
        },
        detalles_snapshot: [
          {
            codigo: esMedico ? "SRV-MED-01" : "SRV-PSI-01",
            descripcion: conceptoFactura,
            cantidad: 1,
            precio_unitario: montoNumerico,
            descuento: 0,
            impuestos: "IVA_0",
          },
        ],
      });

    if (dbError) {
      throw new Error(
        `Error BD guardando la factura electrónica: ${dbError.message}`,
      );
    }

    if (!resultadoSri.exito) {
      return NextResponse.json(
        {
          error: "El SRI devolvió o rechazó el comprobante.",
          estado: resultadoSri.estadoSri,
          clave_acceso: claveAcceso,
          detalles: resultadoSri.mensajes,
        },
        { status: 422 },
      );
    }

    return NextResponse.json({
      mensaje:
        resultadoSri.estadoSri === "autorizada"
          ? "Factura autorizada por el SRI correctamente."
          : "Factura recibida por el SRI y en proceso de autorización.",
      estado: resultadoSri.estadoSri,
      secuencial: secuencialCompleto,
      clave_acceso: claveAcceso,
    });
  } catch (error: unknown) {
    const msgError =
      error instanceof Error ? error.message : "Error desconocido";
    console.error("[Billing API Nativo SRI] Error:", error);
    return NextResponse.json({ error: msgError }, { status: 500 });
  }
}
