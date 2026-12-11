import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

const CORREOS_DEMO = new Set([
  "demo@clinesfera.com",
  "demo-medico@clinesfera.com",
]);

const ROLES_INFO: Record<string, { etiqueta: string; ruta: string }> = {
  psicologo: {
    etiqueta: "Psicólogo Clínico",
    ruta: "/dashboard-psicologo",
  },
  medico: {
    etiqueta: "Médico",
    ruta: "/dashboard-medico",
  },
  paciente: {
    etiqueta: "Paciente",
    ruta: "/dashboard-paciente",
  },
};

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function POST(request: Request) {
  try {
    const resendApiKey = process.env.RESEND_API_KEY;
    if (!resendApiKey) {
      console.error("[notificar-google] Falta RESEND_API_KEY en el entorno.");
      return NextResponse.json(
        { error: "Servicio de correo no configurado." },
        { status: 500 },
      );
    }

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
              // Ignorar si no es posible mutar cookies en este contexto
            }
          },
        },
      },
    );

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user || !user.email) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const emailLower = user.email.toLowerCase();
    if (CORREOS_DEMO.has(emailLower)) {
      return NextResponse.json({ skipped: true, reason: "demo_account" });
    }

    const esGoogle =
      user.app_metadata?.provider === "google" ||
      Boolean(user.identities?.some((id) => id.provider === "google"));

    if (!esGoogle) {
      return NextResponse.json({ skipped: true, reason: "not_google" });
    }

    if (user.user_metadata?.google_verificacion_enviada === true) {
      return NextResponse.json({ skipped: true, reason: "already_sent" });
    }

    let rolSolicitado = "paciente";
    try {
      const body = (await request.json()) as { rol?: string };
      if (body?.rol && body.rol in ROLES_INFO) {
        rolSolicitado = body.rol;
      }
    } catch {
      // Usar rol por defecto si no llega body
    }

    // Marcar antes de enviar para evitar duplicados por llamadas concurrentes
    await supabase.auth.updateUser({
      data: { google_verificacion_enviada: true },
    });

    const infoRol = ROLES_INFO[rolSolicitado] || ROLES_INFO.paciente;
    const nombreCrudo =
      (typeof user.user_metadata?.full_name === "string" &&
        user.user_metadata.full_name) ||
      (typeof user.user_metadata?.name === "string" &&
        user.user_metadata.name) ||
      user.email.split("@")[0];

    const nombreSeguro = escaparHtml(nombreCrudo);
    const correoSeguro = escaparHtml(user.email);
    const fechaEcuador = new Intl.DateTimeFormat("es-EC", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "America/Guayaquil",
    }).format(new Date());

    const urlPanel = `https://www.clinesfera.app${infoRol.ruta}`;

    const html = `
<div style="font-family: Arial, Helvetica, sans-serif; background-color: #f8fafc; padding: 32px 16px; color: #0f172a;">
  <div style="max-width: 540px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 32px;">
    <h2 style="margin: 0 0 12px 0; font-size: 22px; color: #0f172a;">
      ¡Hola, ${nombreSeguro}! Tu cuenta en Clinesfera está lista
    </h2>
    <p style="margin: 0 0 18px 0; font-size: 15px; line-height: 1.6; color: #475569;">
      Te confirmamos que se ha creado y verificado una cuenta en <strong>Clinesfera</strong> vinculada a tu correo de Google.
    </p>
    <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin-bottom: 24px; font-size: 14px; color: #334155;">
      <p style="margin: 0 0 6px 0;"><strong>Correo verificado:</strong> ${correoSeguro}</p>
      <p style="margin: 0 0 6px 0;"><strong>Tipo de perfil:</strong> ${infoRol.etiqueta}</p>
      <p style="margin: 0;"><strong>Fecha de registro:</strong> ${fechaEcuador}</p>
    </div>
    <p style="text-align: center; margin: 24px 0;">
      <a href="${urlPanel}" style="display: inline-block; background-color: #4f46e5; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 15px; padding: 14px 28px; border-radius: 10px;">
        Ingresar a mi panel en Clinesfera
      </a>
    </p>
    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
    <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #64748b;">
      <strong>¿No fuiste tú?</strong> Si no autorizaste la creación de esta cuenta con tu correo de Google, escríbenos de inmediato a
      <a href="mailto:clinesfera@outlook.com" style="color: #4f46e5;">clinesfera@outlook.com</a>
      para desactivarla de forma segura.
    </p>
  </div>
</div>`;

    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Clinesfera <noreply@clinesfera.app>",
        to: [user.email],
        subject: "Confirmación de registro con Google en Clinesfera",
        html,
      }),
    });

    if (!resendRes.ok) {
      const detalle = await resendRes.text();
      console.error("[notificar-google] Error de Resend:", detalle);
      await supabase.auth.updateUser({
        data: { google_verificacion_enviada: false },
      });
      return NextResponse.json(
        { error: "No se pudo enviar el correo de confirmación." },
        { status: 502 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[notificar-google] Error inesperado:", error);
    return NextResponse.json(
      { error: "Error interno al notificar el registro." },
      { status: 500 },
    );
  }
}
