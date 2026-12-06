"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "../../../../lib/supabase";
import Link from "next/link";

type SupabaseErrorLike = {
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
};

export default function PerfilMedicoPage() {
  const [medicoId, setMedicoId] = useState<string | null>(null);
  const [estadoVerificacion, setEstadoVerificacion] = useState("pendiente");

  // Credenciales clínicas obligatorias
  const [nombresReales, setNombresReales] = useState("Doctor");
  const [apellidosReales, setApellidosReales] = useState("");
  const [registroSenescyt, setRegistroSenescyt] = useState("");
  const [codigoMSP, setCodigoMSP] = useState("");
  const [especialidad, setEspecialidad] = useState("Medicina General");

  // Identidad pública y Marketplace (/directorio y /p/[id])
  const [nombreComercial, setNombreComercial] = useState("");
  const [eslogan, setEslogan] = useState("");
  const [precioConsulta, setPrecioConsulta] = useState<string>("40");
  const [modalidad, setModalidad] = useState("Ambas");
  const [ciudad, setCiudad] = useState("");
  const [telefono, setTelefono] = useState("");
  const [colorMarca, setColorMarca] = useState("#0D9488");
  const [bio, setBio] = useState("");
  const [videoPresentacionUrl, setVideoPresentacionUrl] = useState("");

  const [perfilExiste, setPerfilExiste] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [cargandoPerfil, setCargandoPerfil] = useState(true);
  const [enlaceCopiado, setEnlaceCopiado] = useState(false);
  const [mensajeGuardado, setMensajeGuardado] = useState<{
    texto: string;
    tipo: "exito" | "error";
  } | null>(null);

  // Integraciones
  const [cargandoGoogle, setCargandoGoogle] = useState(false);
  const [desconectandoGoogle, setDesconectandoGoogle] = useState(false);
  const [conectadoGoogle, setConectadoGoogle] = useState(false);
  const [mensajeGoogle, setMensajeGoogle] = useState<{
    texto: string;
    tipo: "exito" | "error";
  } | null>(null);

  const cargarPerfil = useCallback(async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;

      setMedicoId(session.user.id);

      const { data, error } = await supabase
        .from("perfil_medico")
        .select("*")
        .eq("medico_id", session.user.id)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        setPerfilExiste(true);
        setEstadoVerificacion(data.estado_verificacion || "pendiente");
        setNombresReales(data.nombres || "Doctor");
        setApellidosReales(data.apellidos || "");
        setEspecialidad(data.especialidad || "Medicina General");
        setRegistroSenescyt(data.registro_senescyt || "");
        setCodigoMSP(data.codigo_msp || "");

        // Campos de Marketplace
        setNombreComercial(data.nombre_comercial || "");
        setEslogan(data.eslogan || "");
        setPrecioConsulta(
          data.precio_consulta !== null && data.precio_consulta !== undefined
            ? String(data.precio_consulta)
            : "40",
        );
        setModalidad(data.modalidad || "Ambas");
        setCiudad(data.ciudad || "");
        setTelefono(data.telefono || "");
        setColorMarca(data.color_marca || "#0D9488");
        setBio(data.bio || "");
        setVideoPresentacionUrl(data.video_presentacion_url || "");
      }
    } catch (err: unknown) {
      const e = err as SupabaseErrorLike;
      console.error(
        `Error cargando perfil médico (${e?.code ?? "SIN_CODIGO"}): ${e?.message ?? String(err)}`,
      );
    } finally {
      setCargandoPerfil(false);
    }
  }, []);

  useEffect(() => {
    const inicializarPerfil = async () => {
      await cargarPerfil();
    };
    inicializarPerfil();

    const verificarConexion = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.user) return;

        const { data, error } = await supabase
          .from("integraciones_oauth")
          .select("id")
          .or(
            `medico_id.eq.${session.user.id},psicologo_id.eq.${session.user.id}`,
          )
          .eq("proveedor", "google_calendar")
          .eq("estado", "conectado")
          .maybeSingle();

        if (error) {
          const { data: fallbackData } = await supabase
            .from("integraciones_oauth")
            .select("id")
            .eq("psicologo_id", session.user.id)
            .eq("proveedor", "google_calendar")
            .eq("estado", "conectado")
            .maybeSingle();
          setConectadoGoogle(!!fallbackData);
          return;
        }

        setConectadoGoogle(!!data);
      } catch (error) {
        console.error("Error verificando conexión:", error);
      }
    };
    verificarConexion();
  }, [cargarPerfil]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get("google_sync") === "success") {
        setMensajeGoogle({
          texto: "¡Calendario sincronizado con éxito!",
          tipo: "exito",
        });
        window.history.replaceState(
          {},
          document.title,
          window.location.pathname,
        );
      } else if (urlParams.get("error")) {
        setMensajeGoogle({
          texto: "Hubo un error al sincronizar el calendario.",
          tipo: "error",
        });
        window.history.replaceState(
          {},
          document.title,
          window.location.pathname,
        );
      }
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  const conectarGoogleCalendar = () => {
    setCargandoGoogle(true);
    window.location.href = "/api/calendario/conectar";
  };

  const desconectarGoogleCalendar = async () => {
    const confirmar = window.confirm(
      "¿Deseas desconectar tu cuenta de Google Calendar? Las nuevas consultas dejarán de sincronizarse automáticamente.",
    );
    if (!confirmar) return;

    setDesconectandoGoogle(true);
    setMensajeGoogle(null);

    try {
      const respuesta = await fetch("/api/calendario/desconectar", {
        method: "POST",
      });
      const datos = await respuesta.json();

      if (!respuesta.ok) {
        throw new Error(
          datos.error || "No se pudo desconectar Google Calendar.",
        );
      }

      setConectadoGoogle(false);
      setMensajeGoogle({
        texto: "Cuenta de Google Calendar desconectada correctamente.",
        tipo: "exito",
      });
    } catch (error: unknown) {
      const mensaje =
        error instanceof Error
          ? error.message
          : "Hubo un error al desconectar el calendario.";
      setMensajeGoogle({
        texto: mensaje,
        tipo: "error",
      });
    } finally {
      setDesconectandoGoogle(false);
    }
  };

  const copiarEnlacePublico = async () => {
    if (!medicoId) return;
    const url = `${window.location.origin}/p/${medicoId}`;
    try {
      await navigator.clipboard.writeText(url);
      setEnlaceCopiado(true);
      setTimeout(() => setEnlaceCopiado(false), 2500);
    } catch {
      alert(`Tu enlace público es: ${url}`);
    }
  };

  const guardarCambios = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setMensajeGuardado(null);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;

      const precioNumerico = parseFloat(precioConsulta);

      const payload = {
        nombres: nombresReales.trim(),
        apellidos: apellidosReales.trim(),
        especialidad: especialidad.trim(),
        registro_senescyt: registroSenescyt.trim(),
        codigo_msp: codigoMSP.trim(),
        nombre_comercial: nombreComercial.trim() || null,
        eslogan: eslogan.trim() || null,
        precio_consulta: Number.isNaN(precioNumerico) ? 0 : precioNumerico,
        modalidad,
        ciudad: ciudad.trim() || null,
        telefono: telefono.trim() || null,
        color_marca: colorMarca || "#0D9488",
        bio: bio.trim() || null,
        video_presentacion_url: videoPresentacionUrl.trim() || null,
        updated_at: new Date().toISOString(),
      };

      if (perfilExiste) {
        const { error } = await supabase
          .from("perfil_medico")
          .update(payload)
          .eq("medico_id", session.user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("perfil_medico").insert({
          medico_id: session.user.id,
          ...payload,
        });
        if (error) throw error;
        setPerfilExiste(true);
      }

      setMensajeGuardado({
        texto: "¡Perfil Médico y escaparate público guardados correctamente!",
        tipo: "exito",
      });
    } catch (err: unknown) {
      const e = err as SupabaseErrorLike;
      const mensaje =
        err instanceof Error
          ? err.message
          : e?.message || "Error desconocido al guardar.";
      setMensajeGuardado({
        texto: `Hubo un error al guardar los cambios: ${mensaje}`,
        tipo: "error",
      });
    } finally {
      setGuardando(false);
    }
  };

  if (cargandoPerfil) {
    return (
      <div className="p-8 flex justify-center items-center h-full">
        <div className="w-10 h-10 border-4 border-teal-200 border-t-teal-600 rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto animate-in fade-in duration-500 h-full pb-20">
      <div className="mb-8 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-3xl font-black text-slate-900">
              Mi Perfil Profesional
            </h1>
            <span
              className={`text-xs font-black uppercase tracking-wider px-3 py-1 rounded-full ${
                estadoVerificacion === "aprobado"
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-amber-50 text-amber-700 border border-amber-200"
              }`}
            >
              {estadoVerificacion === "aprobado"
                ? "✓ Visible en Directorio"
                : "⏳ Verificación Pendiente"}
            </span>
          </div>
          <p className="text-slate-500 font-medium">
            Configura tus credenciales clínicas (MSP/SENESCYT) y tu escaparate
            público en Clinesfera.
          </p>
        </div>

        {medicoId && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={copiarEnlacePublico}
              className="px-4 py-2.5 bg-white border border-slate-200 hover:border-teal-500 text-slate-700 hover:text-teal-700 font-bold text-sm rounded-xl shadow-sm transition-all"
            >
              {enlaceCopiado ? "✓ Enlace Copiado" : "Copiar Enlace"}
            </button>
            <Link
              href={`/p/${medicoId}`}
              target="_blank"
              className="px-4 py-2.5 bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm rounded-xl shadow-sm transition-all"
            >
              Ver Perfil Público ↗
            </Link>
          </div>
        )}
      </div>

      {mensajeGuardado && (
        <div
          className={`mb-6 p-4 rounded-xl font-bold flex items-center gap-3 ${
            mensajeGuardado.tipo === "exito"
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-rose-50 text-rose-700 border border-rose-200"
          }`}
        >
          {mensajeGuardado.tipo === "exito" ? "✅" : "⚠️"}{" "}
          {mensajeGuardado.texto}
        </div>
      )}

      {mensajeGoogle && (
        <div
          className={`mb-6 p-4 rounded-xl font-bold flex items-center gap-3 ${
            mensajeGoogle.tipo === "exito"
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-rose-50 text-rose-700 border border-rose-200"
          }`}
        >
          {mensajeGoogle.tipo === "exito" ? "🎉" : "⚠️"} {mensajeGoogle.texto}
        </div>
      )}

      <form onSubmit={guardarCambios} className="space-y-8">
        {/* SECCIÓN LEGAL */}
        <div className="bg-white p-6 md:p-8 rounded-3xl border border-slate-200 shadow-sm">
          <h2 className="text-xl font-black text-slate-900 mb-6 flex items-center gap-2">
            <svg
              className="w-6 h-6 text-teal-600"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
              />
            </svg>
            Credenciales Clínicas (Obligatorio)
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Nombres del Profesional
              </label>
              <input
                type="text"
                required
                value={nombresReales}
                onChange={(e) => setNombresReales(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Apellidos
              </label>
              <input
                type="text"
                required
                value={apellidosReales}
                onChange={(e) => setApellidosReales(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Especialidad
              </label>
              <input
                type="text"
                required
                value={especialidad}
                onChange={(e) => setEspecialidad(e.target.value)}
                placeholder="Ej: Medicina Interna"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Registro SENESCYT
              </label>
              <input
                type="text"
                required
                value={registroSenescyt}
                onChange={(e) => setRegistroSenescyt(e.target.value)}
                placeholder="Ej: 1004-2022-221234"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Código MSP (Recetario)
              </label>
              <input
                type="text"
                required
                value={codigoMSP}
                onChange={(e) => setCodigoMSP(e.target.value)}
                placeholder="Libro y Folio"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium text-slate-900"
              />
            </div>
          </div>
        </div>

        {/* SECCIÓN MARKETPLACE E IDENTIDAD VISUAL */}
        <div className="bg-white p-6 md:p-8 rounded-3xl border border-slate-200 shadow-sm">
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
              <svg
                className="w-6 h-6 text-teal-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9"
                />
              </svg>
              Escaparate Público y Directorio
            </h2>
            <span className="text-xs font-bold bg-teal-50 text-teal-700 border border-teal-200 px-3 py-1 rounded-full w-fit">
              Activo en /directorio y /p/[id]
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Nombre Comercial / Consultorio
              </label>
              <input
                type="text"
                value={nombreComercial}
                onChange={(e) => setNombreComercial(e.target.value)}
                placeholder="Ej: Consultorio Médico Dr. Pérez"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Eslogan / Frase Destacada
              </label>
              <input
                type="text"
                value={eslogan}
                onChange={(e) => setEslogan(e.target.value)}
                placeholder="Ej: Medicina preventiva basada en evidencia"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Precio Consulta (USD)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={precioConsulta}
                onChange={(e) => setPrecioConsulta(e.target.value)}
                placeholder="40.00"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Modalidad de Atención
              </label>
              <select
                value={modalidad}
                onChange={(e) => setModalidad(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium"
              >
                <option value="Ambas">Online y Presencial</option>
                <option value="Online">Solo Online (Teleconsulta)</option>
                <option value="Presencial">Solo Presencial</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Color de Marca
              </label>
              <div className="flex items-center gap-3 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50">
                <input
                  type="color"
                  value={colorMarca}
                  onChange={(e) => setColorMarca(e.target.value)}
                  className="w-10 h-8 rounded cursor-pointer border-0 bg-transparent"
                />
                <span className="font-mono text-sm font-bold text-slate-700 uppercase">
                  {colorMarca}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Ciudad Base
              </label>
              <input
                type="text"
                value={ciudad}
                onChange={(e) => setCiudad(e.target.value)}
                placeholder="Ej: Quito, Ibarra, Guayaquil"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Teléfono / WhatsApp Profesional
              </label>
              <input
                type="tel"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="Ej: +593 99 123 4567"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium"
              />
            </div>
          </div>

          <div className="mb-6">
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Video de Presentación (YouTube o Vimeo)
            </label>
            <input
              type="url"
              value={videoPresentacionUrl}
              onChange={(e) => setVideoPresentacionUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium"
            />
            <p className="text-xs text-slate-400 font-medium mt-1.5">
              Un video breve de 30 a 60 segundos aumenta la confianza del
              paciente antes de agendar.
            </p>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Biografía y Enfoque Clínico
            </label>
            <textarea
              rows={4}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Describe tu formación, experiencia hospitalaria y áreas de atención..."
              className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none font-medium resize-y"
            />
          </div>
        </div>

        {/* INTEGRACIONES */}
        <div className="bg-white p-6 md:p-8 rounded-3xl border border-slate-200 shadow-sm">
          <h3 className="text-xl font-black text-slate-900 mb-2 flex items-center gap-2">
            <svg
              className="w-6 h-6 text-teal-600"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
              />
            </svg>
            Integraciones Clinesfera
          </h3>
          <p className="text-slate-500 text-sm mb-6 max-w-2xl font-medium">
            Conecta tu cuenta de Google para sincronizar tus citas médicas
            automáticamente con tu calendario personal.
          </p>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 bg-slate-50 rounded-2xl border border-slate-100">
            <div className="flex items-center gap-4">
              <svg
                className="w-8 h-8 shrink-0"
                viewBox="0 0 24 24"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  fill="#4285F4"
                />
                <path
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  fill="#34A853"
                />
                <path
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  fill="#FBBC05"
                />
                <path
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  fill="#EA4335"
                />
              </svg>
              <div>
                <h4 className="font-bold text-slate-900">Google Calendar</h4>
                <p className="text-xs text-slate-500 font-medium">
                  Sincronización automática de citas y Google Meet
                </p>
              </div>
            </div>

            {conectadoGoogle ? (
              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                <span className="px-4 py-2.5 font-bold rounded-xl bg-emerald-50 text-emerald-700 border-2 border-emerald-200 flex items-center justify-center gap-2 text-sm">
                  ✅ Conectado
                </span>
                <button
                  type="button"
                  onClick={desconectarGoogleCalendar}
                  disabled={desconectandoGoogle}
                  className="flex-1 sm:flex-none px-4 py-2.5 font-bold rounded-xl bg-white border-2 border-rose-200 hover:bg-rose-50 hover:border-rose-400 text-rose-600 shadow-sm transition-all disabled:opacity-50 text-sm"
                >
                  {desconectandoGoogle ? "Desconectando..." : "Desconectar"}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={conectarGoogleCalendar}
                disabled={cargandoGoogle}
                className="w-full sm:w-auto px-6 py-2.5 font-bold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 bg-white border-2 border-slate-200 hover:border-teal-600 hover:text-teal-600 text-slate-700 disabled:opacity-50"
              >
                {cargandoGoogle ? "Conectando..." : "Conectar Calendario"}
              </button>
            )}
          </div>
        </div>

        <div className="flex justify-end pt-4">
          <button
            type="submit"
            disabled={guardando}
            className="px-8 py-3.5 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl shadow-lg transition-all disabled:opacity-50 flex items-center gap-2"
          >
            {guardando && (
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
            )}
            Guardar Perfil Completo
          </button>
        </div>
      </form>
    </div>
  );
}
