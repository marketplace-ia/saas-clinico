import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";

const CORREOS_DEMO = new Set([
  "demo@clinesfera.com",
  "demo-medico@clinesfera.com",
]);

const esUsuarioDemo = (email?: string | null) =>
  Boolean(email && CORREOS_DEMO.has(email.toLowerCase()));

const esRolEquipoAdmin = (rol: string) =>
  rol === "equipo_administrativo" || rol === "secretaria";

function getDashboardPorRol(rol: string): string {
  switch (rol) {
    case "psicologo":
      return "/dashboard-psicologo";
    case "medico":
      return "/dashboard-medico";
    case "equipo_administrativo":
    case "secretaria":
      return "/dashboard-administracion";
    default:
      return "/dashboard-paciente";
  }
}

export async function proxy(request: NextRequest) {
  const currentPath = request.nextUrl.pathname;

  // VÍA LIBRE INMEDIATA PARA ARCHIVOS DE INDEXACIÓN (SEO)
  if (currentPath === "/robots.txt" || currentPath === "/sitemap.xml") {
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({
    request: { headers: request.headers },
  });

  try {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value),
            );
            supabaseResponse = NextResponse.next({
              request: { headers: request.headers },
            });
            cookiesToSet.forEach(({ name, value, options }) =>
              supabaseResponse.cookies.set(name, value, options),
            );
          },
        },
      },
    );

    const timeout = (ms: number) =>
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Timeout Supabase - 8s")), ms),
      );

    let user: User | null = null;

    try {
      const authResult = await Promise.race([
        Promise.resolve(supabase.auth.getUser()),
        timeout(8000),
      ]);
      user = authResult.data?.user || null;
    } catch (e) {
      console.error("[PROXY DIAGNÓSTICO] El servidor no pudo autenticar:", e);
    }

    // Si es una petición a /api/* con Bearer token sin cookies, verificar el token
    if (!user && currentPath.startsWith("/api/")) {
      const authHeader = request.headers.get("authorization");
      if (authHeader?.startsWith("Bearer ")) {
        try {
          const bearerToken = authHeader.slice(7).trim();
          const tokenRes = await Promise.race([
            Promise.resolve(supabase.auth.getUser(bearerToken)),
            timeout(8000),
          ]);
          user = tokenRes.data?.user || null;
        } catch (e) {
          console.error("[PROXY DIAGNÓSTICO] Fallo verificando Bearer:", e);
        }
      }
    }

    // APIs: vía libre para usuarios reales, pero SOLO LECTURA para cuentas demo
    if (currentPath.startsWith("/api/")) {
      if (esUsuarioDemo(user?.email)) {
        const metodo = request.method.toUpperCase();
        const esEscritura = ["POST", "PUT", "PATCH", "DELETE"].includes(metodo);
        const esRutaAsistente =
          currentPath.startsWith("/api/asistente") ||
          currentPath.startsWith("/api/assistant") ||
          currentPath.startsWith("/api/chat");
        const esOAuthCalendario = currentPath.startsWith(
          "/api/calendario/conectar",
        );

        if ((esEscritura && !esRutaAsistente) || esOAuthCalendario) {
          return NextResponse.json(
            {
              error:
                "Modo Tour Interactivo (solo lectura): esta acción está deshabilitada. Crea tu cuenta gratuita para guardar cambios reales.",
            },
            { status: 403 },
          );
        }
      }

      return supabaseResponse;
    }

    // Si un usuario sin sesión intenta abrir la activación administrativa, enviarlo a login-personal en modo activación
    if (
      !user &&
      (currentPath.startsWith("/activacion-administracion") ||
        currentPath.startsWith("/activacion-secretaria"))
    ) {
      return NextResponse.redirect(
        new URL("/login-personal?activacion=1", request.url),
      );
    }

    // LISTA BLANCA PÚBLICA (Incluye /directorio y /p/)
    if (
      !user &&
      !currentPath.startsWith("/login") &&
      !currentPath.startsWith("/login-personal") &&
      !currentPath.startsWith("/registro") &&
      !currentPath.startsWith("/auth") &&
      !currentPath.startsWith("/acceso-personal") &&
      !currentPath.startsWith("/comunidad") &&
      !currentPath.startsWith("/directorio") &&
      !currentPath.startsWith("/privacidad") &&
      !currentPath.startsWith("/proximamente") &&
      !currentPath.startsWith("/p/") &&
      !currentPath.startsWith("/recuperar") &&
      !currentPath.startsWith("/actualizar-password") &&
      currentPath !== "/"
    ) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    if (user) {
      let rol = "paciente";

      try {
        const roleResult = await Promise.race([
          Promise.resolve(
            supabase
              .from("roles_usuarios")
              .select("rol")
              .eq("correo", user.email!)
              .maybeSingle(),
          ),
          timeout(8000),
        ]);

        if (roleResult.data?.rol) {
          rol = String(roleResult.data.rol).toLowerCase().trim();
        }
      } catch (e) {
        console.error("[PROXY ERROR] Fallo al buscar rol:", e);
      }

      const dashboardDestino = getDashboardPorRol(rol);
      const esEquipoAdmin = esRolEquipoAdmin(rol);
      const modoActivacion =
        request.nextUrl.searchParams.get("activacion") === "1";

      // PROTECCIÓN DEL PANEL DE ADMINISTRADOR (Clinesfera SuperAdmin)
      if (currentPath.startsWith("/admin")) {
        const adminEmail =
          process.env.NEXT_PUBLIC_SUPERADMIN_EMAIL ||
          "pinedaesteban535@gmail.com";
        if (user.email !== adminEmail) {
          return NextResponse.redirect(new URL(dashboardDestino, request.url));
        }
      }

      // Redirigir /activacion-secretaria a /activacion-administracion
      if (currentPath.startsWith("/activacion-secretaria")) {
        return NextResponse.redirect(
          new URL("/activacion-administracion", request.url),
        );
      }

      // Impedir que médicos o psicólogos entren a la activación de equipo administrativo
      if (
        currentPath.startsWith("/activacion-administracion") &&
        (rol === "medico" || rol === "psicologo")
      ) {
        return NextResponse.redirect(new URL(dashboardDestino, request.url));
      }

      if (
        currentPath.startsWith("/dashboard-psicologo") &&
        rol !== "psicologo"
      ) {
        return NextResponse.redirect(new URL(dashboardDestino, request.url));
      }

      if (currentPath.startsWith("/dashboard-medico") && rol !== "medico") {
        return NextResponse.redirect(new URL(dashboardDestino, request.url));
      }

      if (currentPath.startsWith("/dashboard-paciente") && rol !== "paciente") {
        return NextResponse.redirect(new URL(dashboardDestino, request.url));
      }

      if (
        currentPath.startsWith("/dashboard-administracion") &&
        !esEquipoAdmin
      ) {
        return NextResponse.redirect(new URL(dashboardDestino, request.url));
      }

      // Compatibilidad temporal para rutas antiguas /dashboard-secretaria/*
      if (currentPath.startsWith("/dashboard-secretaria")) {
        if (esEquipoAdmin) {
          const nuevaRuta = currentPath.replace(
            /^\/dashboard-secretaria/,
            "/dashboard-administracion",
          );
          return NextResponse.redirect(new URL(nuevaRuta, request.url));
        }
        return NextResponse.redirect(new URL(dashboardDestino, request.url));
      }

      // Si inició sesión en /login-personal?activacion=1 y aún no es personal clínico/admin, enviarlo a canjear su código
      if (
        currentPath === "/login-personal" &&
        modoActivacion &&
        rol !== "medico" &&
        rol !== "psicologo" &&
        !esEquipoAdmin
      ) {
        return NextResponse.redirect(
          new URL("/activacion-administracion", request.url),
        );
      }

      if (
        ["/login", "/login-personal", "/", "/acceso-personal"].includes(
          currentPath,
        )
      ) {
        return NextResponse.redirect(new URL(dashboardDestino, request.url));
      }
    }

    return supabaseResponse;
  } catch (error) {
    console.error("\n[PROXY ERROR CRÍTICO]:", error);
    return supabaseResponse;
  }
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
