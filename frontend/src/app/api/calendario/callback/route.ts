import { NextResponse } from "next/server";
import { google } from "googleapis";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function obtenerRutaPerfilPorCorreo(email?: string | null) {
  if (!email) return "/dashboard-psicologo/perfil";

  const { data } = await supabaseAdmin
    .from("roles_usuarios")
    .select("rol")
    .eq("correo", email)
    .maybeSingle();

  if (data?.rol === "medico") return "/dashboard-medico/perfil";
  return "/dashboard-psicologo/perfil";
}

export async function GET(request: Request) {
  let rutaPerfil = "/dashboard-psicologo/perfil";

  try {
    const url = new URL(request.url);
    const code = url.searchParams.get("code");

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
              // Ignorar si la respuesta no permite escribir cookies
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
      console.error("[Google Callback] Sesión inválida:", authError);
      return NextResponse.redirect(
        new URL(`${rutaPerfil}?error=sesion_no_encontrada`, request.url),
      );
    }

    rutaPerfil = await obtenerRutaPerfilPorCorreo(user.email);

    if (!code) {
      return NextResponse.redirect(
        new URL(`${rutaPerfil}?error=permiso_denegado`, request.url),
      );
    }

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL || "https://www.clinesfera.app";

    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      `${appUrl}/api/calendario/callback`,
    );

    const { tokens } = await oauth2Client.getToken(code);

    const { data: existente } = await supabaseAdmin
      .from("integraciones_oauth")
      .select("id")
      .eq("psicologo_id", user.id)
      .eq("proveedor", "google_calendar")
      .maybeSingle();

    const payload = {
      psicologo_id: user.id,
      proveedor: "google_calendar",
      access_token: tokens.access_token,
      ...(tokens.refresh_token && { refresh_token: tokens.refresh_token }),
      estado: "conectado",
      updated_at: new Date().toISOString(),
    };

    const { error: dbError } = existente
      ? await supabaseAdmin
          .from("integraciones_oauth")
          .update(payload)
          .eq("id", existente.id)
      : await supabaseAdmin.from("integraciones_oauth").insert(payload);

    if (dbError) {
      console.error("[Google Callback] Error guardando DB:", dbError);
      return NextResponse.redirect(
        new URL(`${rutaPerfil}?error=fallo_guardado_db`, request.url),
      );
    }

    return NextResponse.redirect(
      new URL(`${rutaPerfil}?google_sync=success`, request.url),
    );
  } catch (error: unknown) {
    console.error("[Google Callback Error Crítico]:", error);
    return NextResponse.redirect(
      new URL(`${rutaPerfil}?error=fallo_critico`, request.url),
    );
  }
}
