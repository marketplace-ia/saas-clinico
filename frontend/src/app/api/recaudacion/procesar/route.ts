import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export async function POST(request: Request) {
  try {
    // 1. Validar token de sesión
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "No autorizado. Se requiere token de sesión." },
        { status: 401 },
      );
    }

    const token = authHeader.replace("Bearer ", "").trim();
    const {
      data: { user },
      error: authError,
    } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json(
        { error: "Sesión inválida o expirada." },
        { status: 401 },
      );
    }

    // 2. Validar parámetros
    const { recaudacion_id, cita_id, accion } = await request.json();

    if (!recaudacion_id || (accion !== "aprobar" && accion !== "rechazar")) {
      return NextResponse.json(
        { error: "Parámetros inválidos para procesar el pago." },
        { status: 400 },
      );
    }

    // 3. Cargar transacción con titular real
    const { data: rec, error: recError } = await supabaseAdmin
      .from("recaudacion_pacientes")
      .select("id, estado_pago, cita_id, medico_id, psicologo_id, monto_pagado")
      .eq("id", recaudacion_id)
      .single();

    if (recError || !rec) {
      return NextResponse.json(
        { error: "Transacción no encontrada." },
        { status: 404 },
      );
    }

    // 4. Autorización estricta: solo el titular o su Equipo Administrativo activo
    const esTitularDirecto =
      (Boolean(rec.medico_id) && rec.medico_id === user.id) ||
      (Boolean(rec.psicologo_id) && rec.psicologo_id === user.id);

    let esEquipoAdminAutorizado = false;

    if (!esTitularDirecto) {
      const { data: staff } = await supabaseAdmin
        .from("perfil_secretaria")
        .select("medico_id, psicologo_id, estado")
        .eq("id", user.id)
        .eq("estado", "activo")
        .maybeSingle();

      if (staff) {
        if (
          rec.medico_id &&
          staff.medico_id === rec.medico_id &&
          !staff.psicologo_id
        ) {
          esEquipoAdminAutorizado = true;
        } else if (
          rec.psicologo_id &&
          staff.psicologo_id === rec.psicologo_id &&
          !staff.medico_id
        ) {
          esEquipoAdminAutorizado = true;
        }
      }
    }

    if (!esTitularDirecto && !esEquipoAdminAutorizado) {
      return NextResponse.json(
        {
          error:
            "Acceso denegado: no tienes permisos para auditar pagos de este consultorio.",
        },
        { status: 403 },
      );
    }

    // 5. Idempotencia
    if (rec.estado_pago === "confirmed" || rec.estado_pago === "rejected") {
      return NextResponse.json(
        { error: "Este pago ya fue procesado anteriormente." },
        { status: 409 },
      );
    }

    const nuevoEstadoPago = accion === "aprobar" ? "confirmed" : "rejected";
    const nuevoEstadoPagosTabla =
      accion === "aprobar" ? "confirmado" : "rechazado";
    const entidadReferencia = cita_id || rec.cita_id;
    const ahoraIso = new Date().toISOString();

    // 6. Actualizar recaudacion_pacientes
    const { error: updateRecError } = await supabaseAdmin
      .from("recaudacion_pacientes")
      .update({ estado_pago: nuevoEstadoPago })
      .eq("id", recaudacion_id);

    if (updateRecError) {
      throw new Error(`Fallo en Recaudación: ${updateRecError.message}`);
    }

    // 7. Sincronizar public.pagos respetando la máquina de estados del trigger
    if (entidadReferencia) {
      const { data: pagoGen } = await supabaseAdmin
        .from("pagos")
        .select("id, estado, monto, monto_esperado")
        .eq("entidad_tipo", "cita")
        .eq("entidad_id", entidadReferencia)
        .maybeSingle();

      if (
        pagoGen &&
        pagoGen.estado !== "confirmado" &&
        pagoGen.estado !== "rechazado" &&
        pagoGen.estado !== "cancelado"
      ) {
        if (pagoGen.estado !== "en_revision") {
          const { error: errRev } = await supabaseAdmin
            .from("pagos")
            .update({ estado: "en_revision" })
            .eq("id", pagoGen.id);

          if (errRev) {
            throw new Error(`Error pasando pago a revisión: ${errRev.message}`);
          }
        }

        const montoFinal = Number(
          pagoGen.monto_esperado ?? pagoGen.monto ?? rec.monto_pagado ?? 0,
        );

        const payloadFinal =
          accion === "aprobar"
            ? {
                estado: "confirmado",
                monto_aplicado: montoFinal,
                fecha_validacion: ahoraIso,
              }
            : {
                estado: "rechazado",
                fecha_validacion: ahoraIso,
              };

        const { error: errFinal } = await supabaseAdmin
          .from("pagos")
          .update(payloadFinal)
          .eq("id", pagoGen.id);

        if (errFinal) {
          throw new Error(
            `Error actualizando estado en pagos: ${errFinal.message}`,
          );
        }

        const actorLabel = esEquipoAdminAutorizado
          ? "Equipo Administrativo"
          : rec.medico_id
            ? "Médico"
            : "Psicólogo";

        await supabaseAdmin.from("payment_status_history").insert({
          pago_id: pagoGen.id,
          estado_anterior: pagoGen.estado,
          estado_nuevo: nuevoEstadoPagosTabla,
          usuario_accion: user.id,
          observacion: `${actorLabel} ha ${accion === "aprobar" ? "aprobado" : "rechazado"} el pago de la cita.`,
        });
      }

      // 8. Confirmar cita en calendario si se aprobó el pago
      if (nuevoEstadoPago === "confirmed") {
        const colTitular = rec.medico_id ? "medico_id" : "psicologo_id";
        const idTitular = rec.medico_id || rec.psicologo_id;

        if (idTitular) {
          await supabaseAdmin
            .from("citas")
            .update({ estado: "confirmed" })
            .eq("id", entidadReferencia)
            .eq(colTitular, idTitular);
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("Error en procesar pago:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error interno" },
      { status: 400 },
    );
  }
}
