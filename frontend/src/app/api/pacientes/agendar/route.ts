import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

function calcularFechaYHoras(
  fechaRaw: string | null,
  horaRaw: string | null,
  fechaHoraRaw: string | null,
): { fecha: string; hora_inicio: string; hora_fin: string } | null {
  let fecha = (fechaRaw || "").trim();
  let horaBase = (horaRaw || "").trim();

  if ((!fecha || !horaBase) && fechaHoraRaw) {
    const matchLocal = fechaHoraRaw.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
    if (matchLocal) {
      fecha = matchLocal[1];
      horaBase = matchLocal[2];
    } else {
      const parsed = new Date(fechaHoraRaw);
      if (!Number.isNaN(parsed.getTime())) {
        fecha = parsed.toISOString().slice(0, 10);
        horaBase = parsed.toISOString().slice(11, 16);
      }
    }
  }

  if (!fecha || !horaBase) return null;

  const partes = horaBase.split(":");
  const horas = Number(partes[0]);
  const minutos = Number(partes[1] ?? "0");

  if (Number.isNaN(horas) || Number.isNaN(minutos)) return null;

  const hhInicio = String(horas).padStart(2, "0");
  const mmInicio = String(minutos).padStart(2, "0");
  const hora_inicio = `${hhInicio}:${mmInicio}:00`;

  const totalMinFin = horas * 60 + minutos + 60;
  let hora_fin = "23:59:00";
  if (totalMinFin < 24 * 60) {
    const hhFin = String(Math.floor(totalMinFin / 60)).padStart(2, "0");
    const mmFin = String(totalMinFin % 60).padStart(2, "0");
    hora_fin = `${hhFin}:${mmFin}:00`;
  }

  return { fecha, hora_inicio, hora_fin };
}

function separarNombreCompleto(nombreCompleto: string): {
  nombres: string;
  apellidos: string;
} {
  const limpio = nombreCompleto.trim().replace(/\s+/g, " ");
  const partes = limpio.split(" ");
  if (partes.length === 1) {
    return { nombres: partes[0], apellidos: "" };
  }
  const corte = Math.ceil(partes.length / 2);
  return {
    nombres: partes.slice(0, corte).join(" "),
    apellidos: partes.slice(corte).join(" "),
  };
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();

    const profesionalId = (
      (formData.get("profesional_id") as string) ||
      (formData.get("medico_id") as string) ||
      (formData.get("psicologo_id") as string) ||
      ""
    ).trim();

    const rolSolicitado = ((formData.get("rol") as string) || "").trim();
    const file = formData.get("comprobante") as File | null;
    const nombrePaciente = ((formData.get("nombre") as string) || "").trim();
    const emailPaciente = ((formData.get("email") as string) || "")
      .trim()
      .toLowerCase();
    const telefonoPaciente = (
      (formData.get("telefono") as string) || ""
    ).trim();
    const modalidadCita = (
      (formData.get("modalidad") as string) || "Online"
    ).trim();
    const citaReferenciaId = ((formData.get("cita_id") as string) || "").trim();

    const horario = calcularFechaYHoras(
      formData.get("fecha") as string | null,
      formData.get("hora") as string | null,
      formData.get("fechaHora") as string | null,
    );

    if (
      !profesionalId ||
      !file ||
      (!citaReferenciaId && (!horario || !nombrePaciente))
    ) {
      return NextResponse.json(
        { error: "Faltan datos obligatorios para completar la reserva." },
        { status: 400 },
      );
    }

    if (!ALLOWED_MIMES.includes(file.type)) {
      return NextResponse.json(
        { error: "Formato no permitido. Solo JPG, PNG, WEBP o PDF." },
        { status: 400 },
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "El archivo excede 5MB. Por favor, reduce el tamaño." },
        { status: 400 },
      );
    }

    // 1. Detectar si el profesional es médico o psicólogo
    let rolFinal: "medico" | "psicologo" =
      rolSolicitado === "medico" ? "medico" : "psicologo";

    if (rolSolicitado !== "medico" && rolSolicitado !== "psicologo") {
      const { data: esMedico } = await supabaseAdmin
        .from("perfil_medico")
        .select("medico_id")
        .eq("medico_id", profesionalId)
        .maybeSingle();

      if (esMedico) {
        rolFinal = "medico";
      }
    }

    const columnaProfesional =
      rolFinal === "medico" ? "medico_id" : "psicologo_id";

    // 2. Obtener tenant_id del profesional
    const { data: tenantUser } = await supabaseAdmin
      .from("tenant_users")
      .select("tenant_id")
      .eq("usuario_id", profesionalId)
      .maybeSingle();

    if (!tenantUser?.tenant_id) {
      return NextResponse.json(
        {
          error:
            "El profesional aún no tiene un consultorio activo configurado para recibir pagos.",
        },
        { status: 400 },
      );
    }

    const tenantId = tenantUser.tenant_id;

    // 3. Subir comprobante de pago al bucket privado
    const extension =
      file.type === "application/pdf"
        ? "pdf"
        : file.type === "image/png"
          ? "png"
          : file.type === "image/webp"
            ? "webp"
            : "jpg";

    const fileBuffer = await file.arrayBuffer();
    const safeFileName = `pacientes/${tenantId}/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from("comprobantes_pacientes")
      .upload(safeFileName, fileBuffer, { contentType: file.type });

    if (uploadError) {
      console.error("[API Agendar Upload Error]:", uploadError);
      return NextResponse.json(
        { error: "No se pudo guardar el comprobante en el servidor." },
        { status: 500 },
      );
    }

    // 4. Buscar o crear el registro del paciente vinculado al profesional
    let pacienteId: string | null = null;

    if (emailPaciente) {
      const { data: pacienteExistente } = await supabaseAdmin
        .from("pacientes")
        .select("id")
        .eq(columnaProfesional, profesionalId)
        .eq("email", emailPaciente)
        .maybeSingle();

      if (pacienteExistente?.id) {
        pacienteId = pacienteExistente.id;
      }
    }

    if (!pacienteId && nombrePaciente) {
      const { nombres, apellidos } = separarNombreCompleto(nombrePaciente);
      const { data: nuevoPaciente, error: errPaciente } = await supabaseAdmin
        .from("pacientes")
        .insert({
          tenant_id: tenantId,
          [columnaProfesional]: profesionalId,
          nombres,
          apellidos: apellidos || null,
          nombre_completo: nombrePaciente,
          email: emailPaciente || null,
          telefono: telefonoPaciente || null,
          estado: "Activo",
        })
        .select("id")
        .single();

      if (errPaciente) {
        console.error("[API Agendar Paciente Error]:", errPaciente);
      } else if (nuevoPaciente?.id) {
        pacienteId = nuevoPaciente.id;
      }
    }

    // 5. Crear la cita si no venía una cita de referencia
    let citaId = citaReferenciaId;

    if (!citaId && horario) {
      const { data: nuevaCita, error: citaError } = await supabaseAdmin
        .from("citas")
        .insert({
          tenant_id: tenantId,
          [columnaProfesional]: profesionalId,
          nombre_paciente: nombrePaciente || "Paciente",
          paciente_correo: emailPaciente || null,
          paciente_telefono: telefonoPaciente || null,
          fecha: horario.fecha,
          hora_inicio: horario.hora_inicio,
          hora_fin: horario.hora_fin,
          modalidad: modalidadCita,
          estado: "requested",
        })
        .select("id")
        .single();

      if (citaError || !nuevaCita) {
        console.error("[API Agendar Cita Error]:", citaError);
        return NextResponse.json(
          { error: "No se pudo registrar la cita en la agenda." },
          { status: 500 },
        );
      }
      citaId = nuevaCita.id;
    }

    // 6. Registrar recaudación en revisión
    const montoPagado = parseFloat((formData.get("monto") as string) || "0");

    const { error: recaudacionError } = await supabaseAdmin
      .from("recaudacion_pacientes")
      .insert({
        tenant_id: tenantId,
        cita_id: citaId,
        [columnaProfesional]: profesionalId,
        monto_pagado: Number.isNaN(montoPagado) ? 0 : montoPagado,
        comprobante_url: safeFileName,
        estado_pago: "en_revision",
      });

    if (recaudacionError) {
      console.error("[API Agendar Recaudacion Error]:", recaudacionError);
      return NextResponse.json(
        { error: "La cita se registró, pero hubo un error guardando el pago." },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      cita_id: citaId,
      paciente_id: pacienteId,
      rol: rolFinal,
    });
  } catch (error: unknown) {
    console.error("[API Agendar Error]:", error);
    return NextResponse.json(
      { error: "Error interno en el servidor." },
      { status: 500 },
    );
  }
}

type OnboardingPayload = {
  tipo: "consentimiento" | "historia_dinamica";
  cita_id: string;
  paciente_id: string;
  profesional_id: string;
  rol: "medico" | "psicologo";
  plantilla_id?: string | null;
  firma_base64?: string;
  firma_fisica?: boolean;
  respuestas_json?: Record<string, string | boolean | string[]>;
};

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as OnboardingPayload;
    const {
      tipo,
      cita_id,
      paciente_id,
      profesional_id,
      rol,
      plantilla_id,
      firma_base64,
      firma_fisica,
      respuestas_json,
    } = body;

    if (!tipo || !cita_id || !paciente_id || !profesional_id) {
      return NextResponse.json(
        { error: "Datos de onboarding incompletos." },
        { status: 400 },
      );
    }

    // Verificar que la cita realmente pertenezca al profesional indicado
    const columnaProfesional = rol === "medico" ? "medico_id" : "psicologo_id";

    const { data: citaValida } = await supabaseAdmin
      .from("citas")
      .select("id")
      .eq("id", cita_id)
      .eq(columnaProfesional, profesional_id)
      .maybeSingle();

    if (!citaValida) {
      return NextResponse.json(
        { error: "Referencia de cita no válida." },
        { status: 403 },
      );
    }

    if (tipo === "consentimiento") {
      if (firma_fisica) {
        return NextResponse.json({
          success: true,
          modalidad_firma: "presencial",
        });
      }

      if (!firma_base64 || !firma_base64.startsWith("data:image/")) {
        return NextResponse.json(
          { error: "Firma digital no válida." },
          { status: 400 },
        );
      }

      const { error: errFirma } = await supabaseAdmin
        .from("consentimientos_firmados")
        .insert({
          plantilla_id: plantilla_id || null,
          paciente_id,
          psicologo_id: profesional_id,
          firma_base64,
          fecha_firma: new Date().toISOString(),
        });

      if (errFirma) {
        console.error("[API Onboarding CI Error]:", errFirma);
        return NextResponse.json(
          { error: "No se pudo guardar el consentimiento firmado." },
          { status: 500 },
        );
      }

      return NextResponse.json({ success: true, modalidad_firma: "virtual" });
    }

    if (tipo === "historia_dinamica") {
      if (!plantilla_id || !respuestas_json) {
        return NextResponse.json(
          { error: "Faltan la plantilla o las respuestas clínicas." },
          { status: 400 },
        );
      }

      const { error: errHistoria } = await supabaseAdmin
        .from("historias_dinamicas_pacientes")
        .insert({
          plantilla_id,
          paciente_id,
          profesional_id,
          respuestas_json,
        });

      if (errHistoria) {
        console.error("[API Onboarding Historia Error]:", errHistoria);
        return NextResponse.json(
          { error: "No se pudo guardar la ficha clínica previa." },
          { status: 500 },
        );
      }

      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { error: "Tipo de operación no soportado." },
      { status: 400 },
    );
  } catch (error: unknown) {
    console.error("[API Onboarding PATCH Error]:", error);
    return NextResponse.json(
      { error: "Error procesando los datos pre-consulta." },
      { status: 500 },
    );
  }
}
