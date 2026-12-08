import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function verificarSuperAdmin(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { error: "No autorizado: falta token de sesión.", status: 401 };
  }

  const token = authHeader.replace("Bearer ", "").trim();
  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(token);

  if (error || !user) {
    return { error: "Sesión inválida o expirada.", status: 401 };
  }

  const adminEmail = (
    process.env.SUPERADMIN_EMAIL ||
    process.env.NEXT_PUBLIC_SUPERADMIN_EMAIL ||
    "pinedaesteban535@gmail.com"
  ).toLowerCase();

  if (user.email?.toLowerCase() !== adminEmail) {
    return {
      error: "Acceso denegado: se requieren privilegios de SuperAdmin.",
      status: 403,
    };
  }

  return { user };
}

export async function POST(request: Request) {
  try {
    const authCheck = await verificarSuperAdmin(request);
    if ("error" in authCheck) {
      return NextResponse.json(
        { error: authCheck.error },
        { status: authCheck.status },
      );
    }

    const { pago_id, motivo_rechazo } = await request.json();
    if (!pago_id) {
      return NextResponse.json(
        { error: "Falta el ID del pago en la petición." },
        { status: 400 },
      );
    }

    const { data: pago, error: errFind } = await supabaseAdmin
      .from("pagos")
      .select("id, estado")
      .eq("id", pago_id)
      .single();

    if (errFind || !pago) {
      return NextResponse.json(
        { error: "No se encontró el pago." },
        { status: 404 },
      );
    }

    if (pago.estado === "confirmado") {
      return NextResponse.json(
        { error: "No se puede rechazar un pago ya confirmado." },
        { status: 409 },
      );
    }

    if (pago.estado === "rechazado") {
      return NextResponse.json(
        { error: "Este comprobante ya fue rechazado." },
        { status: 409 },
      );
    }

    // 1. Satisfacer máquina de estados pasando por en_revision
    if (pago.estado !== "en_revision") {
      const { error: errRev } = await supabaseAdmin
        .from("pagos")
        .update({ estado: "en_revision" })
        .eq("id", pago_id);

      if (errRev) throw new Error(`Error BD (revisión): ${errRev.message}`);
    }

    // 2. Aplicar rechazo final
    const { error } = await supabaseAdmin
      .from("pagos")
      .update({
        estado: "rechazado",
        fecha_validacion: new Date().toISOString(),
      })
      .eq("id", pago_id);

    if (error) throw new Error(`Error BD: ${error.message}`);

    await supabaseAdmin.from("payment_status_history").insert({
      pago_id,
      estado_anterior: pago.estado,
      estado_nuevo: "rechazado",
      usuario_accion: authCheck.user.id,
      observacion: motivo_rechazo || "Comprobante rechazado por SuperAdmin.",
    });

    return NextResponse.json({
      success: true,
      mensaje:
        "Comprobante rechazado exitosamente. La cuenta sigue restringida.",
    });
  } catch (error: unknown) {
    let msg = "Error desconocido en el servidor";
    if (error instanceof Error) msg = error.message;
    else if (typeof error === "object" && error !== null && "message" in error)
      msg = String((error as { message: unknown }).message);

    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
