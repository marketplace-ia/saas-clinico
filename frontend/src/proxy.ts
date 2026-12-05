import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";

function getDashboardPorRol(rol: string): string {
  switch (rol) {
    case "psicologo":
      return "/dashboard-psicologo";
    case "medico":
      return "/dashboard-medico";
    case "secretaria":
      return "/dashboard-secretaria";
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

  console.log(`\n[PROXY START] Petición a: ${currentPath}`);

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

    // VÍA LIBRE PARA APIs
    if (currentPath.startsWith("/api/")) {
      return supabaseResponse;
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

        if (roleResult.data && roleResult.data.rol) {
          rol = roleResult.data.rol as string;
        }
      } catch (e) {
        console.error("[PROXY ERROR] Fallo al buscar rol:", e);
      }

      const dashboardDestino = getDashboardPorRol(rol);

      // PROTECCIÓN DEL PANEL DE ADMINISTRADOR (Clinesfera SuperAdmin)
      if (currentPath.startsWith("/admin")) {
        const adminEmail =
          process.env.NEXT_PUBLIC_SUPERADMIN_EMAIL ||
          "pinedaesteban535@gmail.com";
        if (user.email !== adminEmail) {
          return NextResponse.redirect(new URL(dashboardDestino, request.url));
        }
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
        currentPath.startsWith("/dashboard-secretaria") &&
        rol !== "secretaria"
      ) {
        return NextResponse.redirect(new URL(dashboardDestino, request.url));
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
