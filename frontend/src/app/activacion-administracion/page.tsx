"use client";

import { useState, useEffect } from "react";
import { supabase } from "../../../lib/supabase";
import { useRouter } from "next/navigation";

export default function ActivacionEquipoAdministrativoPage() {
  const router = useRouter();

  const [codigo, setCodigo] = useState("");
  const [nombre, setNombre] = useState("");
  const [cargando, setCargando] = useState(false);
  const [verificando, setVerificando] = useState(true);
  const [error, setError] = useState("");
  const [usuario, setUsuario] = useState<{ id: string; email: string } | null>(
    null,
  );

  useEffect(() => {
    let cancelado = false;

    const verificarSesion = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (cancelado) return;

        if (!session?.user) {
          router.replace("/login-personal?activacion=1");
          return;
        }

        // Si ya tiene un vínculo activo, entrar directo al panel
        const { data: perfilActivo } = await supabase
          .from("perfil_secretaria")
          .select("estado")
          .eq("id", session.user.id)
          .maybeSingle();

        if (cancelado) return;

        if (perfilActivo?.estado === "activo") {
          router.replace("/dashboard-administracion");
          return;
        }

        setUsuario({
          id: session.user.id,
          email: session.user.email || "",
        });
      } finally {
        if (!cancelado) setVerificando(false);
      }
    };

    void verificarSesion();

    return () => {
      cancelado = true;
    };
  }, [router]);

  const vincularCuenta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usuario) return;

    setCargando(true);
    setError("");

    try {
      const codigoLimpio = codigo.trim().toUpperCase();
      const nombreLimpio = nombre.trim();

      if (nombreLimpio.length < 2) {
        throw new Error("Ingresa tu nombre completo.");
      }

      if (!/^ADM-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(codigoLimpio)) {
        throw new Error(
          "Formato de código inválido. Debe tener el formato ADM-XXXX-XXXX proporcionado por el especialista.",
        );
      }

      const { error: rpcError } = await supabase.rpc(
        "vincular_equipo_administrativo",
        {
          p_codigo: codigoLimpio,
          p_nombre: nombreLimpio,
        },
      );

      if (rpcError) throw rpcError;

      router.replace("/dashboard-administracion");
    } catch (err: unknown) {
      console.error(err);
      setError(
        err instanceof Error
          ? err.message
          : "No pudimos vincular tu cuenta. Verifica el código con el profesional.",
      );
    } finally {
      setCargando(false);
    }
  };

  if (verificando) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-indigo-600 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 font-sans">
      <div className="max-w-md w-full bg-white p-8 md:p-10 rounded-3xl shadow-xl border border-slate-200">
        <div className="w-14 h-14 bg-indigo-50 text-indigo-700 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-indigo-100 font-black text-xl">
          EA
        </div>

        <h1 className="text-2xl font-black text-slate-900 text-center mb-2">
          Activación · Equipo Administrativo
        </h1>
        <p className="text-slate-500 text-sm text-center mb-6 font-medium">
          Ingresa el código de invitación temporal que te generó tu Médico o
          Psicólogo titular para acceder exclusivamente a su consultorio.
        </p>

        {usuario?.email && (
          <div className="mb-6 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-600 text-center">
            Cuenta conectada:{" "}
            <span className="font-bold text-slate-900">{usuario.email}</span>
          </div>
        )}

        {error && (
          <div className="bg-red-50 text-red-700 p-4 rounded-xl text-sm font-bold mb-6 border border-red-200">
            {error}
          </div>
        )}

        <form onSubmit={vincularCuenta} className="space-y-5">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Tu Nombre Completo
            </label>
            <input
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Ana Pérez"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-slate-900"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Código de Invitación
            </label>
            <input
              type="text"
              required
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.toUpperCase())}
              placeholder="ADM-XXXX-XXXX"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-mono text-sm uppercase tracking-wider text-slate-900"
            />
          </div>

          <button
            type="submit"
            disabled={cargando}
            className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3.5 px-6 rounded-xl transition-all shadow-md mt-2 flex justify-center items-center gap-2 disabled:opacity-50"
          >
            {cargando ? (
              <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              "Vincular al Consultorio"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
