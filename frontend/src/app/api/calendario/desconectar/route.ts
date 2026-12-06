import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

interface IntegracionRow {
  id: string;
  access_token?: string | null;
  refresh_token?: string | null;
}

export async function POST() {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) =>
                cookieStore.set(name, value, options),
              );
            } catch {
              // Ignorar si no se pueden escribir cookies en esta respuesta
            }
          },
        },
      },
    );

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Sesión no válida o expirada." },
        { status: 401 },
      );
    }

    const [resPsicologo, resMedico] = await Promise.all([
      supabaseAdmin
        .from("integraciones_oauth")
        .select("id, access_token, refresh_token")
        .eq("psicologo_id", user.id)
        .eq("proveedor", "google_calendar"),
      supabaseAdmin
        .from("integraciones_oauth")
        .select("id, access_token, refresh_token")
        .eq("medico_id", user.id)
        .eq("proveedor", "google_calendar"),
    ]);

    const mapaIntegraciones = new Map<string, IntegracionRow>();
    for (const fila of [
      ...((resPsicologo.data as IntegracionRow[] | null) || []),
      ...((resMedico.data as IntegracionRow[] | null) || []),
    ]) {
      mapaIntegraciones.set(fila.id, fila);
    }

    const integraciones = Array.from(mapaIntegraciones.values());

    // Revocar el token en Google (si falla porque ya expiró, continuamos igual)
    for (const integracion of integraciones) {
      const tokenARevocar =
        integracion.refresh_token || integracion.access_token;
      if (!tokenARevocar) continue;

      try {
        await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: tokenARevocar }),
        });
      } catch (revokeErr) {
        console.warn(
          "[Google Disconnect] No se pudo revocar token:",
          revokeErr,
        );
      }
    }

    if (integraciones.length > 0) {
      const ids = integraciones.map((item) => item.id);
      const { error: deleteError } = await supabaseAdmin
        .from("integraciones_oauth")
        .delete()
        .in("id", ids);

      if (deleteError) {
        throw new Error(
          `No se pudo eliminar la integración: ${deleteError.message}`,
        );
      }
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const mensaje =
      error instanceof Error
        ? error.message
        : "Error interno al desconectar Google Calendar.";
    console.error("[Google Disconnect Error]:", mensaje);
    return NextResponse.json({ error: mensaje }, { status: 500 });
  }
}
