import { NextResponse } from "next/server";
import { google, type calendar_v3 } from "googleapis";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

function calcularHoraFin(horaInicio: string): string {
  const [horasStr, minutosStr = "00"] = horaInicio.split(":");
  const horaFin = (parseInt(horasStr, 10) + 1) % 24;
  return `${horaFin.toString().padStart(2, "0")}:${minutosStr}:00`;
}

export async function POST(request: Request) {
  try {
    const { cita_id } = await request.json();

    if (!cita_id) {
      return NextResponse.json({ error: "Falta cita_id" }, { status: 400 });
    }

    const { data: cita, error: citaError } = await supabaseAdmin
      .from("citas")
      .select("*")
      .eq("id", cita_id)
      .single();

    if (citaError || !cita) {
      return NextResponse.json(
        { error: "Cita no encontrada." },
        { status: 404 },
      );
    }

    if (cita.google_event_id) {
      return NextResponse.json({
        success: true,
        googleEventId: cita.google_event_id,
        meetUrl: cita.meet_url || cita.enlace_reunion || null,
        alreadySynced: true,
      });
    }

    const profesionalId = cita.medico_id || cita.psicologo_id;

    if (!profesionalId) {
      return NextResponse.json(
        { error: "La cita no tiene profesional asignado." },
        { status: 400 },
      );
    }

    const { data: integracion, error: intError } = await supabaseAdmin
      .from("integraciones_oauth")
      .select("id, access_token, refresh_token")
      .eq("psicologo_id", profesionalId)
      .eq("proveedor", "google_calendar")
      .maybeSingle();

    if (intError || !integracion) {
      return NextResponse.json(
        { error: "No hay integración de calendario activa." },
        { status: 400 },
      );
    }

    const appUrl = (
      process.env.NEXT_PUBLIC_APP_URL || "https://www.clinesfera.app"
    ).replace(/\/$/, "");

    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      `${appUrl}/api/calendario/callback`,
    );

    oauth2Client.setCredentials({
      access_token: integracion.access_token,
      refresh_token: integracion.refresh_token,
    });

    // Persistir automáticamente el access_token cuando Google lo renueve
    oauth2Client.on("tokens", async (tokens) => {
      if (!tokens.access_token && !tokens.refresh_token) return;
      await supabaseAdmin
        .from("integraciones_oauth")
        .update({
          ...(tokens.access_token && { access_token: tokens.access_token }),
          ...(tokens.refresh_token && { refresh_token: tokens.refresh_token }),
          updated_at: new Date().toISOString(),
        })
        .eq("id", integracion.id);
    });

    const calendar = google.calendar({ version: "v3", auth: oauth2Client });

    const horaInicioSegura =
      cita.hora_inicio.length === 5
        ? `${cita.hora_inicio}:00`
        : cita.hora_inicio;

    const horaFinBase = cita.hora_fin || calcularHoraFin(horaInicioSegura);
    const horaFinSegura =
      horaFinBase.length === 5 ? `${horaFinBase}:00` : horaFinBase;

    const startDateTime = new Date(
      `${cita.fecha}T${horaInicioSegura}-05:00`,
    ).toISOString();
    const endDateTime = new Date(
      `${cita.fecha}T${horaFinSegura}-05:00`,
    ).toISOString();

    const correoPacienteValido =
      typeof cita.paciente_correo === "string" &&
      cita.paciente_correo.includes("@") &&
      cita.paciente_correo.trim().toLowerCase() !== "sin_correo@clinesfera.com"
        ? cita.paciente_correo.trim()
        : null;

    const modalidadLower = (cita.modalidad || "").toLowerCase();
    const esOnline =
      modalidadLower === "online" ||
      modalidadLower === "virtual" ||
      modalidadLower === "teleconsulta";

    const eventoBase: calendar_v3.Schema$Event = {
      summary: `Clinesfera: Consulta con ${cita.nombre_paciente}`,
      description: `Cita ID: ${cita.id}\nContacto: ${correoPacienteValido || cita.paciente_telefono || "N/A"}\nModalidad: ${cita.modalidad || "Consulta"}`,
      start: { dateTime: startDateTime, timeZone: "America/Guayaquil" },
      end: { dateTime: endDateTime, timeZone: "America/Guayaquil" },
      ...(correoPacienteValido
        ? { attendees: [{ email: correoPacienteValido }] }
        : {}),
      colorId: "5",
    };

    let response;
    if (esOnline) {
      try {
        response = await calendar.events.insert({
          calendarId: "primary",
          conferenceDataVersion: 1,
          sendUpdates: correoPacienteValido ? "all" : "none",
          requestBody: {
            ...eventoBase,
            conferenceData: {
              createRequest: {
                requestId: `clinesfera-${cita.id}`,
                conferenceSolutionKey: { type: "hangoutsMeet" },
              },
            },
          },
        });
      } catch (meetErr) {
        console.warn(
          "[Google Sync] No se pudo crear Google Meet, creando evento estándar:",
          meetErr,
        );
        response = await calendar.events.insert({
          calendarId: "primary",
          sendUpdates: correoPacienteValido ? "all" : "none",
          requestBody: eventoBase,
        });
      }
    } else {
      response = await calendar.events.insert({
        calendarId: "primary",
        sendUpdates: correoPacienteValido ? "all" : "none",
        requestBody: eventoBase,
      });
    }

    const googleEventId = response.data.id || null;
    const meetUrlReal =
      response.data.hangoutLink ||
      response.data.conferenceData?.entryPoints?.find(
        (ep) => ep.entryPointType === "video",
      )?.uri ||
      null;

    if (googleEventId || meetUrlReal) {
      await supabaseAdmin
        .from("citas")
        .update({
          ...(googleEventId && { google_event_id: googleEventId }),
          ...(meetUrlReal && {
            meet_url: meetUrlReal,
            enlace_reunion: meetUrlReal,
          }),
        })
        .eq("id", cita.id);
    }

    return NextResponse.json({
      success: true,
      googleEventId,
      meetUrl: meetUrlReal,
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      console.error("[Google Sync Error]:", error.message);
    }
    return NextResponse.json(
      { error: "Fallo en sincronización" },
      { status: 500 },
    );
  }
}
