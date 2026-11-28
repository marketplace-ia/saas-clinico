import { supabase } from "./supabase";

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || "https://saas-clinico-2ge6.vercel.app"
).replace(/\/$/, "");

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface ApiRequestOptions {
  method?: HttpMethod;
  body?: Record<string, unknown> | FormData;
  headers?: Record<string, string>;
  requireAuth?: boolean;
}

export async function apiRequest<T = Record<string, unknown>>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { method = "GET", body, headers = {}, requireAuth = false } = options;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const finalHeaders: Record<string, string> = { ...headers };

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (session?.access_token) {
    finalHeaders.Authorization = `Bearer ${session.access_token}`;
  } else if (requireAuth) {
    throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.");
  }

  const isFormData = body instanceof FormData;
  if (body && !isFormData && !finalHeaders["Content-Type"]) {
    finalHeaders["Content-Type"] = "application/json";
  }

  const response = await fetch(url, {
    method,
    headers: finalHeaders,
    body: body ? (isFormData ? body : JSON.stringify(body)) : undefined,
  });

  const text = await response.text();
  let parsed: unknown = null;

  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { raw: text };
  }

  if (!response.ok) {
    const errObj = parsed as { error?: string; message?: string } | null;
    const message =
      errObj?.error ||
      errObj?.message ||
      `Error ${response.status} al conectar con el servidor.`;
    throw new Error(message);
  }

  return parsed as T;
}
