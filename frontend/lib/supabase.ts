import { createBrowserClient } from "@supabase/ssr";

const CORREOS_DEMO = new Set([
  "demo@clinesfera.com",
  "demo-medico@clinesfera.com",
]);

function esTokenDemo(authHeader: string | null): boolean {
  if (!authHeader?.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  const partes = token.split(".");
  if (partes.length < 2) return false;

  try {
    const base64 = partes[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      "=",
    );
    const payload = JSON.parse(atob(padded)) as { email?: string };
    return Boolean(
      payload.email && CORREOS_DEMO.has(payload.email.toLowerCase()),
    );
  } catch {
    return false;
  }
}

const fetchConBloqueoDemo: typeof fetch = async (input, init) => {
  const urlStr =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;

  const method = (
    init?.method || (input instanceof Request ? input.method : "GET")
  ).toUpperCase();

  const esEscritura =
    method === "POST" ||
    method === "PUT" ||
    method === "PATCH" ||
    method === "DELETE";

  if (esEscritura) {
    const esRutaAuthPermitida =
      urlStr.includes("/auth/v1/token") || urlStr.includes("/auth/v1/logout");
    const esFirmaLecturaStorage = urlStr.includes("/storage/v1/object/sign/");

    if (!esRutaAuthPermitida && !esFirmaLecturaStorage) {
      const headers = new Headers(
        init?.headers || (input instanceof Request ? input.headers : undefined),
      );
      const authHeader =
        headers.get("authorization") || headers.get("Authorization");

      if (esTokenDemo(authHeader)) {
        return new Response(
          JSON.stringify({
            message:
              "Modo Tour Interactivo (solo lectura): los cambios no se guardan. Crea tu cuenta gratuita para usar todas las funciones.",
            code: "DEMO_READ_ONLY",
            details: "Cuenta de demostración en modo solo lectura.",
            hint: "Regístrate gratis en Clinesfera para guardar tus datos.",
          }),
          {
            status: 403,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
    }
  }

  return fetch(input, init);
};

export const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  {
    global: {
      fetch: fetchConBloqueoDemo,
    },
  },
);
