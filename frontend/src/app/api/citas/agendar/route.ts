import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      throw new Error(
        "Credenciales de servidor no configuradas correctamente.",
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    let body;
    try {
      body = await req.json();
    } catch (e) {
      console.error("Error leyendo JSON de la petición:", e);
      throw new Error("Formato de datos inválido.");
    }

    const {
      psicologo_id,
      medico_id,
      paciente_correo,
      paciente_nombre,
      fecha,
      hora_inicio,
      paciente_telefono,
      modalidad,
      estado,
    } = body;

    const profesionalId = medico_id || psicologo_id;
    const esMedico = Boolean(medico_id && !psicologo_id);
    const columnaProfesional = esMedico ? "medico_id" : "psicologo_id";

    if (!profesionalId || !paciente_correo || !fecha || !hora_inicio) {
      return NextResponse.json(
        { error: "Faltan datos obligatorios para agendar." },
        { status: 400 },
      );
    }

    const perfilQuery = esMedico
      ? supabase
          .from("perfil_medico")
          .select("precio_consulta")
          .eq("medico_id", profesionalId)
          .maybeSingle()
      : supabase
          .from("perfil_psicologo")
          .select("precio_consulta")
          .eq("psicologo_id", profesionalId)
          .maybeSingle();

    const [pacienteRes, profesionalRes, tenantRes] = await Promise.all([
      supabase
        .from("roles_usuarios")
        .select("id")
        .eq("correo", paciente_correo)
        .maybeSingle(),
      perfilQuery,
      supabase
        .from("tenant_users")
        .select("tenant_id")
        .eq("usuario_id", profesionalId)
        .maybeSingle(),
    ]);

    const precio = profesionalRes.data?.precio_consulta || 50.0;
    const tenant_id = tenantRes.data?.tenant_id || null;

    const horaInicioNormalizada =
      hora_inicio.length === 5 ? `${hora_inicio}:00` : hora_inicio;

    // 1. DOUBLE-BOOKING PREVENTION
    const { data: conflicto } = await supabase
      .from("citas")
      .select("id")
      .eq(columnaProfesional, profesionalId)
      .eq("fecha", fecha)
      .eq("hora_inicio", horaInicioNormalizada)
      .neq("estado", "cancelled")
      .neq("estado", "Cancelada")
      .neq("estado", "rejected")
      .neq("estado", "rechazado");

    if (conflicto && conflicto.length > 0) {
      return NextResponse.json(
        { error: "Este horario acaba de ser reservado por alguien más." },
        { status: 409 },
      );
    }

    const partesHora = horaInicioNormalizada.split(":");
    const horaInt = parseInt(partesHora[0], 10);
    const minutoStr = partesHora[1] || "00";
    const horaFinInt = (horaInt + 1) % 24;
    const hora_fin = `${horaFinInt.toString().padStart(2, "0")}:${minutoStr}:00`;

    // 2. MODALIDAD Y GENERACIÓN DE ENLACE VIRTUAL
    const modalidadFinal = modalidad || "Virtual";
    let enlaceReunion = null;
    const esOnline =
      modalidadFinal === "Online" ||
      modalidadFinal === "Virtual" ||
      modalidadFinal === "Teleconsulta";

    if (esOnline) {
      const chars = "abcdefghijklmnopqrstuvwxyz";
      const g = (len: number) =>
        Array.from({ length: len })
          .map(() => chars.charAt(Math.floor(Math.random() * chars.length)))
          .join("");
      const meetCode = `${g(3)}-${g(4)}-${g(3)}`;

      enlaceReunion = `https://meet.google.com/${meetCode}`;
    }

    const estadosPermitidos = ["requested", "confirmed", "Programada"];
    const estadoFinal = estadosPermitidos.includes(estado)
      ? estado
      : "requested";

    // 3. REGISTRAR CITA Y BLOQUEAR EL CALENDARIO
    const { data: cita, error: errCita } = await supabase
      .from("citas")
      .insert({
        tenant_id,
        psicologo_id: esMedico ? null : psicologo_id,
        medico_id: esMedico ? medico_id : null,
        nombre_paciente: paciente_nombre,
        paciente_correo,
        paciente_telefono,
        fecha,
        hora_inicio: horaInicioNormalizada,
        hora_fin,
        modalidad: modalidadFinal,
        estado: estadoFinal,
        enlace_reunion: enlaceReunion,
      })
      .select("id, enlace_reunion")
      .single();

    if (errCita || !cita)
      throw new Error(`Error en BD al crear cita: ${errCita?.message}`);

    const year = new Date().getFullYear();
    const randomCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    const referenciaUnica = `CIT-${year}-${randomCode}`;

    // 4. GENERAR RECAUDACIÓN PENDIENTE
    const { error: errRecaudacion } = await supabase
      .from("recaudacion_pacientes")
      .insert({
        tenant_id,
        cita_id: cita.id,
        ...(esMedico ? { medico_id } : { psicologo_id }),
        monto_pagado: precio,
        estado_pago: "pending",
      });

    if (errRecaudacion)
      console.error("Error BD Recaudación:", errRecaudacion.message);

    if (pacienteRes.data) {
      const { error: errPago } = await supabase.from("pagos").insert({
        usuario_id: pacienteRes.data.id,
        medico_id: esMedico ? medico_id : null,
        psicologo_id: esMedico ? null : psicologo_id,
        referencia_unica: referenciaUnica,
        entidad_tipo: "cita",
        entidad_id: cita.id,
        monto: precio,
        monto_esperado: precio,
        estado: "pending",
        metodo_pago: "bank_transfer",
      });
      if (errPago) console.error("Error BD Pagos:", errPago.message);
    }

    // 5. INTENTO DE SINCRONIZACIÓN
    try {
      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL || "https://www.clinesfera.app";
      const syncUrl = `${appUrl}/api/calendario/sync`;

      await fetch(syncUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: req.headers.get("Authorization") || "",
        },
        body: JSON.stringify({
          cita_id: cita.id,
          enlace_meet: cita.enlace_reunion,
        }),
      });
    } catch (syncErr) {
      console.error("[Google Sync Trigger Error]:", syncErr);
    }

    return NextResponse.json({
      success: true,
      cita_id: cita.id,
      referencia: referenciaUnica,
      enlace_reunion: cita.enlace_reunion,
    });
  } catch (error: unknown) {
    const mensaje =
      error instanceof Error ? error.message : "Error interno del servidor";
    console.error("Error en API de Citas:", mensaje);
    return NextResponse.json({ error: mensaje }, { status: 400 });
  }
}
