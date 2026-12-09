import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabaseAdmin = createClient(supabaseUrl, supabaseKey);

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_MIMES = ["image/jpeg", "image/png", "application/pdf"];

export async function POST(req: Request) {
  let archivoSubidoPath: string | null = null;

  try {
    // 1. Verificación del Token JWT
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "No autorizado. Se requiere un token de sesión." },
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

    // 2. Extraer y validar archivo y cita
    const formData = await req.formData();
    const archivo = formData.get("comprobante") as File | null;
    const cita_id = String(formData.get("cita_id") || "").trim();

    if (!archivo || !cita_id) {
      return NextResponse.json(
        { error: "Faltan datos clave (Cita o Archivo) en la petición." },
        { status: 400 },
      );
    }

    if (!ALLOWED_MIMES.includes(archivo.type)) {
      return NextResponse.json(
        { error: "Formato no permitido. Solo se aceptan JPG, PNG o PDF." },
        { status: 400 },
      );
    }

    if (archivo.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "El archivo excede el límite máximo de 5MB." },
        { status: 400 },
      );
    }

    // 3. Cargar cita maestra y verificar pertenencia al paciente
    const { data: citaData, error: errCita } = await supabaseAdmin
      .from("citas")
      .select("id, tenant_id, medico_id, psicologo_id, paciente_correo")
      .eq("id", cita_id)
      .single();

    if (errCita || !citaData) {
      return NextResponse.json(
        { error: "La cita maestra no existe en el sistema." },
        { status: 404 },
      );
    }

    if (
      citaData.paciente_correo &&
      user.email &&
      citaData.paciente_correo.toLowerCase() !== user.email.toLowerCase()
    ) {
      return NextResponse.json(
        { error: "No autorizado para subir comprobantes de esta cita." },
        { status: 403 },
      );
    }

    const esMedico = Boolean(citaData.medico_id && !citaData.psicologo_id);
    const profesionalId = esMedico ? citaData.medico_id : citaData.psicologo_id;

    // 4. Subir el comprobante al Storage
    const fileBuffer = await archivo.arrayBuffer();
    const fileExt = (archivo.name.split(".").pop() || "jpg").toLowerCase();
    const fileName = `comprobante-${Date.now()}.${fileExt}`;
    const filePath = `pacientes/${user.id}/${cita_id}/${fileName}`;

    const { data: uploadData, error: uploadError } = await supabaseAdmin.storage
      .from("comprobantes_pacientes")
      .upload(filePath, fileBuffer, {
        contentType: archivo.type,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(`Storage rechazó el archivo: ${uploadError.message}`);
    }

    const comprobante_url = uploadData.path;
    archivoSubidoPath = comprobante_url;

    // 5. Averiguar precio base del profesional correcto
    let precioBase = esMedico ? 40 : 50;
    if (profesionalId) {
      const { data: perfil } = esMedico
        ? await supabaseAdmin
            .from("perfil_medico")
            .select("precio_consulta")
            .eq("medico_id", profesionalId)
            .maybeSingle()
        : await supabaseAdmin
            .from("perfil_psicologo")
            .select("precio_consulta")
            .eq("psicologo_id", profesionalId)
            .maybeSingle();

      if (perfil?.precio_consulta) {
        precioBase = Number(perfil.precio_consulta);
      }
    }

    // Resolver tenant_id si la cita no lo tenía
    let finalTenantId = citaData.tenant_id;
    if (!finalTenantId && profesionalId) {
      const { data: tu } = await supabaseAdmin
        .from("tenant_users")
        .select("tenant_id")
        .eq("usuario_id", profesionalId)
        .limit(1)
        .maybeSingle();

      if (tu?.tenant_id) finalTenantId = tu.tenant_id;
    }

    if (!finalTenantId) {
      const { data: tenantPrincipal } = await supabaseAdmin
        .from("tenants")
        .select("id")
        .limit(1)
        .maybeSingle();

      finalTenantId = tenantPrincipal?.id || null;
    }

    // 6. Actualizar o insertar recaudacion_pacientes con medico_id o psicologo_id
    const { data: recExistente } = await supabaseAdmin
      .from("recaudacion_pacientes")
      .select("id")
      .eq("cita_id", cita_id)
      .limit(1)
      .maybeSingle();

    if (!recExistente) {
      const { error: insertError } = await supabaseAdmin
        .from("recaudacion_pacientes")
        .insert({
          tenant_id: finalTenantId,
          cita_id,
          medico_id: esMedico ? citaData.medico_id : null,
          psicologo_id: esMedico ? null : citaData.psicologo_id,
          monto_pagado: precioBase,
          estado_pago: "under_review",
          comprobante_url,
        });

      if (insertError) {
        throw new Error(
          `Fallo en BD al crear la recaudación: ${insertError.message}`,
        );
      }
    } else {
      const { error: updateRecError } = await supabaseAdmin
        .from("recaudacion_pacientes")
        .update({
          medico_id: esMedico ? citaData.medico_id : null,
          psicologo_id: esMedico ? null : citaData.psicologo_id,
          estado_pago: "under_review",
          comprobante_url,
        })
        .eq("id", recExistente.id);

      if (updateRecError) {
        throw new Error(
          `Fallo en BD al actualizar la recaudación: ${updateRecError.message}`,
        );
      }
    }

    // 7. Actualizar la cita maestra y sincronizar tabla pagos
    await supabaseAdmin
      .from("citas")
      .update({ estado: "under_review" })
      .eq("id", cita_id);

    const { data: pagoGen } = await supabaseAdmin
      .from("pagos")
      .select("id, estado")
      .eq("entidad_tipo", "cita")
      .eq("entidad_id", cita_id)
      .limit(1)
      .maybeSingle();

    if (
      pagoGen &&
      pagoGen.estado !== "confirmado" &&
      pagoGen.estado !== "rechazado" &&
      pagoGen.estado !== "cancelado"
    ) {
      await supabaseAdmin
        .from("pagos")
        .update({
          estado: "en_revision",
          comprobante_url,
          medico_id: esMedico ? citaData.medico_id : null,
          psicologo_id: esMedico ? null : citaData.psicologo_id,
        })
        .eq("id", pagoGen.id);
    }

    // Éxito: conservar archivo
    archivoSubidoPath = null;

    return NextResponse.json({
      success: true,
      mensaje: "Archivo recibido y procesado con éxito.",
    });
  } catch (error: unknown) {
    if (archivoSubidoPath) {
      await supabaseAdmin.storage
        .from("comprobantes_pacientes")
        .remove([archivoSubidoPath]);
    }

    const mensajeError =
      error instanceof Error ? error.message : "Error desconocido";
    console.error("API Error de Comprobante:", mensajeError);
    return NextResponse.json({ error: mensajeError }, { status: 500 });
  }
}
