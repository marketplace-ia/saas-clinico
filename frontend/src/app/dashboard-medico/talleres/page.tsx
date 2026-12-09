"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "../../../../lib/supabase";

interface Taller {
  id: string;
  titulo: string;
  descripcion: string;
  fecha: string;
  hora: string;
  modalidad: string;
  tipo: string;
  precio: string;
  limite: number;
  inscritos: number;
  estado: string;
  ingresos: number;
}

interface InscritoReal {
  id: string;
  nombre: string;
  correo: string;
  estado_pago: string;
  aprobado: boolean;
}

interface PerfilEmisorMedico {
  nombre_completo: string;
  nombre_comercial: string;
  especialidad: string;
  ciudad: string;
  color_marca: string;
  registro_senescyt: string;
  codigo_msp: string;
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
    .replace(/\n/g, "<br/>");
}

function formatearNombrePonente(
  nombres?: string | null,
  apellidos?: string | null,
): string {
  const full = `${nombres || ""} ${apellidos || ""}`.trim();
  if (!full) return "Médico Especialista";
  return /^dr(a)?\./i.test(full) ? full : `Dr./Dra. ${full}`;
}

function GestionCongresosMedicoContent() {
  const searchParams = useSearchParams();
  const tabInicial =
    searchParams.get("tab") === "certificados" ? "certificados" : "eventos";

  const [pestana, setPestana] = useState<"eventos" | "certificados">(
    tabInicial,
  );
  const [modalAbierto, setModalAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const [misTalleres, setMisTalleres] = useState<Taller[]>([]);
  const [emisor, setEmisor] = useState<PerfilEmisorMedico>({
    nombre_completo: "Médico Especialista",
    nombre_comercial: "Clinesfera",
    especialidad: "Medicina General",
    ciudad: "Ecuador",
    color_marca: "#0d9488",
    registro_senescyt: "",
    codigo_msp: "",
  });

  const [eventoCertId, setEventoCertId] = useState<string>("");
  const [horasCertificado, setHorasCertificado] = useState<string>("4");
  const [inscritos, setInscritos] = useState<InscritoReal[]>([]);
  const [inscritosEventoId, setInscritosEventoId] = useState<string>("");

  const [nuevoTaller, setNuevoTaller] = useState({
    titulo: "",
    descripcion: "",
    fecha: "",
    hora: "",
    modalidad: "Virtual",
    tipo: "Simposio",
    precio: "",
    limite: "",
  });

  useEffect(() => {
    let montado = true;

    const cargarMisTalleres = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) return;

        const [resTalleres, resPerfil] = await Promise.all([
          supabase
            .from("talleres")
            .select("*")
            .eq("medico_id", session.user.id)
            .order("fecha", { ascending: false }),
          supabase
            .from("perfil_medico")
            .select(
              "nombres, apellidos, especialidad, nombre_comercial, ciudad, color_marca, registro_senescyt, codigo_msp",
            )
            .eq("medico_id", session.user.id)
            .maybeSingle(),
        ]);

        if (resTalleres.error) throw resTalleres.error;

        if (!montado) return;

        if (resPerfil.data) {
          const p = resPerfil.data;
          setEmisor({
            nombre_completo: formatearNombrePonente(p.nombres, p.apellidos),
            nombre_comercial: p.nombre_comercial || "Clinesfera",
            especialidad: p.especialidad || "Medicina General",
            ciudad: p.ciudad || "Ecuador",
            color_marca: p.color_marca || "#0d9488",
            registro_senescyt: p.registro_senescyt || "",
            codigo_msp: p.codigo_msp || "",
          });
        }

        const lista = (resTalleres.data as Taller[]) || [];
        setMisTalleres(lista);
        setEventoCertId((prev) =>
          prev && lista.some((t) => t.id === prev) ? prev : lista[0]?.id || "",
        );
      } catch (error) {
        console.error("Error cargando congresos y eventos:", error);
      } finally {
        if (montado) setCargando(false);
      }
    };

    void cargarMisTalleres();

    return () => {
      montado = false;
    };
  }, [refreshTrigger]);

  useEffect(() => {
    if (pestana !== "certificados" || !eventoCertId) return;
    let montado = true;

    const cargarInscritos = async () => {
      try {
        const { data, error } = await supabase
          .from("taller_inscripciones")
          .select("id, nombre, email, telefono, estado_pago")
          .eq("taller_id", eventoCertId);

        if (error) throw error;

        if (montado) {
          const filas = (data || []) as Array<{
            id: string;
            nombre?: string | null;
            email?: string | null;
            estado_pago?: string | null;
          }>;
          const mapeados: InscritoReal[] = filas.map((f) => ({
            id: f.id,
            nombre: f.nombre?.trim() || "Participante",
            correo: f.email?.trim() || "",
            estado_pago: f.estado_pago?.trim() || "confirmado",
            aprobado: true,
          }));
          setInscritos(mapeados);
        }
      } catch (error) {
        console.error("Error cargando inscritos del evento:", error);
        if (montado) setInscritos([]);
      } finally {
        if (montado) setInscritosEventoId(eventoCertId);
      }
    };

    void cargarInscritos();

    return () => {
      montado = false;
    };
  }, [pestana, eventoCertId]);

  const handleCrearTaller = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error("No autenticado");

      const { data: perfil } = await supabase
        .from("perfil_medico")
        .select("nombres, apellidos, especialidad")
        .eq("medico_id", session.user.id)
        .maybeSingle();

      const ponenteNombre = perfil
        ? formatearNombrePonente(perfil.nombres, perfil.apellidos)
        : emisor.nombre_completo;
      const profesion =
        perfil?.especialidad || emisor.especialidad || "Medicina General";

      const nuevoTallerDB = {
        medico_id: session.user.id,
        psicologo_id: null,
        titulo: nuevoTaller.titulo.trim(),
        descripcion: nuevoTaller.descripcion.trim(),
        fecha: nuevoTaller.fecha || "Por definir",
        hora: nuevoTaller.hora || "00:00",
        modalidad: nuevoTaller.modalidad,
        tipo: nuevoTaller.tipo,
        precio:
          nuevoTaller.precio === "0" || nuevoTaller.precio === ""
            ? "Gratuito"
            : `$${nuevoTaller.precio}`,
        ponente: ponenteNombre,
        profesion,
        limite: Number(nuevoTaller.limite) || 50,
        inscritos: 0,
        estado: "Activo",
        ingresos: 0,
        color_tematico: "teal",
      };

      const { error } = await supabase.from("talleres").insert([nuevoTallerDB]);
      if (error) throw error;

      setModalAbierto(false);
      setNuevoTaller({
        titulo: "",
        descripcion: "",
        fecha: "",
        hora: "",
        modalidad: "Virtual",
        tipo: "Simposio",
        precio: "",
        limite: "",
      });

      setRefreshTrigger((prev) => prev + 1);
      alert("Evento publicado exitosamente en Clinesfera.");
    } catch (error: unknown) {
      alert(
        `Error al crear el evento: ${error instanceof Error ? error.message : "Desconocido"}`,
      );
    } finally {
      setGuardando(false);
    }
  };

  const eliminarTaller = async (id: string, titulo: string) => {
    const confirmar = window.confirm(
      `¿Eliminar permanentemente el evento "${titulo}"? Esta acción no se puede deshacer.`,
    );
    if (!confirmar) return;

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error("No autenticado");

      const { error } = await supabase
        .from("talleres")
        .delete()
        .eq("id", id)
        .eq("medico_id", session.user.id);

      if (error) throw error;
      setRefreshTrigger((prev) => prev + 1);
    } catch (error: unknown) {
      alert(
        `Error al eliminar: ${error instanceof Error ? error.message : "Desconocido"}`,
      );
    }
  };

  const toggleAprobacion = (id: string) => {
    setInscritos((prev) =>
      prev.map((p) => (p.id === id ? { ...p, aprobado: !p.aprobado } : p)),
    );
  };

  const abrirCertificadosDeEvento = (tallerId: string) => {
    setEventoCertId(tallerId);
    setPestana("certificados");
  };

  const imprimirCertificadosSeleccionados = () => {
    const eventoActual = misTalleres.find((t) => t.id === eventoCertId);
    const seleccionados = inscritos.filter((p) => p.aprobado);

    if (!eventoActual || seleccionados.length === 0) {
      alert("Selecciona al menos un asistente para emitir certificados.");
      return;
    }

    const accentColor = emisor.color_marca || "#0d9488";
    const horasNum = Math.max(1, parseInt(horasCertificado, 10) || 1);
    const credenciales = [
      emisor.registro_senescyt
        ? `Reg. SENESCYT: ${escaparHtml(emisor.registro_senescyt)}`
        : "",
      emisor.codigo_msp ? `Código MSP: ${escaparHtml(emisor.codigo_msp)}` : "",
    ]
      .filter(Boolean)
      .join(" &nbsp;|&nbsp; ");

    const fechaHoy = new Intl.DateTimeFormat("es-EC", {
      timeZone: "America/Guayaquil",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date());

    const paginasHtml = seleccionados
      .map((part, idx) => {
        const codigo = `EVT-${eventoActual.id.substring(0, 6).toUpperCase()}-${String(idx + 1).padStart(3, "0")}`;
        return `
          <section class="cert-page">
            <div class="cert-frame">
              <div class="cert-header">
                <div class="brand">${escaparHtml(emisor.nombre_comercial)}</div>
                <div class="meta">${escaparHtml(emisor.ciudad)} · ${escaparHtml(fechaHoy)}</div>
              </div>
              <div class="cert-body">
                <p class="eyebrow">CERTIFICADO DE PARTICIPACIÓN</p>
                <p class="lead">Se otorga el presente reconocimiento a</p>
                <h1 class="recipient">${escaparHtml(part.nombre)}</h1>
                <p class="desc">
                  Por su participación y aprobación en el evento académico
                  <strong>${escaparHtml(eventoActual.titulo)}</strong>
                  (${escaparHtml(eventoActual.tipo)} · Modalidad ${escaparHtml(eventoActual.modalidad)}),
                  realizado el <strong>${escaparHtml(eventoActual.fecha)}</strong>, con una duración de
                  <strong>${horasNum} hora(s) académicas</strong>.
                </p>
              </div>
              <div class="cert-footer">
                <div class="sig">
                  <div class="sig-line"></div>
                  <div class="sig-name">${escaparHtml(emisor.nombre_completo)}</div>
                  <div class="sig-sub">${escaparHtml(emisor.especialidad)}</div>
                  ${credenciales ? `<div class="sig-sub">${credenciales}</div>` : ""}
                </div>
                <div class="code">Código de verificación: ${escaparHtml(codigo)}</div>
              </div>
            </div>
          </section>
        `;
      })
      .join("");

    const html = `
      <!DOCTYPE html>
      <html lang="es">
        <head>
          <meta charset="utf-8" />
          <title>Certificados - ${escaparHtml(eventoActual.titulo)}</title>
          <style>
            @page { size: landscape; margin: 16mm; }
            body { margin: 0; font-family: Helvetica, Arial, sans-serif; color: #0f172a; }
            .cert-page { page-break-after: always; min-height: 175mm; display: flex; align-items: stretch; }
            .cert-page:last-child { page-break-after: auto; }
            .cert-frame { width: 100%; border: 4px solid ${accentColor}; border-radius: 14px; padding: 28px 36px; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box; }
            .cert-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 12px; }
            .brand { font-size: 20px; font-weight: 800; color: ${accentColor}; }
            .meta { font-size: 12px; color: #64748b; font-weight: 600; }
            .cert-body { text-align: center; padding: 20px 28px; }
            .eyebrow { font-size: 13px; letter-spacing: 3px; font-weight: 800; color: ${accentColor}; margin: 0 0 12px 0; }
            .lead { font-size: 15px; color: #475569; margin: 0 0 8px 0; }
            .recipient { font-size: 32px; font-weight: 900; color: #0f172a; margin: 0 0 16px 0; }
            .desc { font-size: 14.5px; line-height: 1.65; color: #334155; max-width: 720px; margin: 0 auto; }
            .cert-footer { text-align: center; padding-top: 16px; }
            .sig-line { width: 260px; border-top: 1.5px solid #334155; margin: 0 auto 8px auto; }
            .sig-name { font-size: 14px; font-weight: 800; color: #0f172a; }
            .sig-sub { font-size: 11.5px; color: #475569; margin-top: 2px; }
            .code { margin-top: 16px; font-size: 10.5px; color: #94a3b8; font-family: monospace; }
          </style>
        </head>
        <body>
          ${paginasHtml}
          <script>window.onload = function() { window.print(); };</script>
        </body>
      </html>
    `;

    const win = window.open("", "_blank", "width=1024,height=720");
    if (!win) {
      alert(
        "El navegador bloqueó la ventana emergente. Permite ventanas emergentes para imprimir o guardar los certificados en PDF.",
      );
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  if (cargando) {
    return (
      <div className="flex justify-center p-12">
        <div className="w-8 h-8 border-4 border-teal-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const cargandoInscritos =
    pestana === "certificados" &&
    Boolean(eventoCertId) &&
    inscritosEventoId !== eventoCertId;
  const aprobadosCount = inscritos.filter((p) => p.aprobado).length;

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto h-full overflow-y-auto pb-20">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">
            Congresos y Eventos
          </h1>
          <p className="text-slate-500 font-medium mt-1">
            Gestiona tus simposios, talleres médicos y la certificación de sus
            asistentes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalAbierto(true)}
          className="bg-teal-600 hover:bg-teal-700 text-white px-6 py-3 rounded-xl font-bold transition-all shadow-md flex items-center gap-2"
        >
          <svg
            className="w-5 h-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 4v16m8-8H4"
            />
          </svg>
          Crear Nuevo Evento
        </button>
      </div>

      {/* PESTAÑAS */}
      <div className="flex flex-wrap gap-2 mb-8">
        <button
          type="button"
          onClick={() => setPestana("eventos")}
          className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all border ${
            pestana === "eventos"
              ? "bg-teal-600 text-white border-teal-600 shadow-sm"
              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
          }`}
        >
          Mis Eventos ({misTalleres.length})
        </button>
        <button
          type="button"
          onClick={() => setPestana("certificados")}
          className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all border ${
            pestana === "certificados"
              ? "bg-teal-600 text-white border-teal-600 shadow-sm"
              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
          }`}
        >
          Certificados de Talleres y Congresos
        </button>
      </div>

      {pestana === "eventos" ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex items-center gap-5">
              <div className="w-14 h-14 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
                <svg
                  className="w-7 h-7"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                  />
                </svg>
              </div>
              <div>
                <p className="text-sm font-bold text-slate-400 uppercase tracking-wider">
                  Total Inscritos
                </p>
                <p className="text-3xl font-black text-slate-900">
                  {misTalleres.reduce((acc, t) => acc + (t.inscritos || 0), 0)}
                </p>
              </div>
            </div>

            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex items-center gap-5">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <svg
                  className="w-7 h-7"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              </div>
              <div>
                <p className="text-sm font-bold text-slate-400 uppercase tracking-wider">
                  Ingresos (Est.)
                </p>
                <p className="text-3xl font-black text-slate-900">
                  $
                  {misTalleres
                    .reduce((acc, t) => acc + Number(t.ingresos || 0), 0)
                    .toFixed(2)}
                </p>
              </div>
            </div>

            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex items-center gap-5">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <svg
                  className="w-7 h-7"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
              </div>
              <div>
                <p className="text-sm font-bold text-slate-400 uppercase tracking-wider">
                  Eventos Creados
                </p>
                <p className="text-3xl font-black text-slate-900">
                  {misTalleres.length}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h2 className="text-lg font-black text-slate-900">
                Historial de Publicaciones
              </h2>
            </div>
            <div className="overflow-x-auto">
              {misTalleres.length === 0 ? (
                <div className="p-14 text-center text-slate-500 font-medium">
                  No has publicado ningún congreso o taller aún.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-white border-b border-slate-100 text-xs uppercase tracking-wider text-slate-400 font-bold">
                      <th className="p-5 font-bold">Evento</th>
                      <th className="p-5 font-bold">Fecha y Hora</th>
                      <th className="p-5 font-bold">Modalidad</th>
                      <th className="p-5 font-bold">Inscritos</th>
                      <th className="p-5 font-bold">Estado</th>
                      <th className="p-5 font-bold text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="align-middle">
                    {misTalleres.map((taller) => (
                      <tr
                        key={taller.id}
                        className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors"
                      >
                        <td className="p-5">
                          <p className="font-bold text-slate-900 line-clamp-1">
                            {taller.titulo}
                          </p>
                          <p className="text-xs font-medium text-slate-500 mt-1">
                            {taller.precio}
                          </p>
                        </td>
                        <td className="p-5">
                          <p className="font-bold text-slate-700 text-sm">
                            {taller.fecha}
                          </p>
                          <p className="text-xs font-medium text-slate-500 mt-0.5">
                            {taller.hora}
                          </p>
                        </td>
                        <td className="p-5">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold ${taller.modalidad === "Virtual" ? "bg-teal-50 text-teal-700" : "bg-rose-50 text-rose-700"}`}
                          >
                            {taller.modalidad}
                          </span>
                        </td>
                        <td className="p-5">
                          <div className="flex items-center gap-2">
                            <div className="w-full bg-slate-100 rounded-full h-2 max-w-20">
                              <div
                                className={`h-2 rounded-full ${taller.inscritos >= taller.limite ? "bg-rose-500" : "bg-emerald-500"}`}
                                style={{
                                  width: `${Math.min(100, (taller.inscritos / (taller.limite || 1)) * 100)}%`,
                                }}
                              ></div>
                            </div>
                            <span className="text-xs font-bold text-slate-600">
                              {taller.inscritos}/{taller.limite}
                            </span>
                          </div>
                        </td>
                        <td className="p-5">
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${taller.estado === "Lleno" ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${taller.estado === "Lleno" ? "bg-rose-500" : "bg-emerald-500"}`}
                            ></span>
                            {taller.estado}
                          </span>
                        </td>
                        <td className="p-5 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                abrirCertificadosDeEvento(taller.id)
                              }
                              className="text-slate-400 hover:text-teal-600 p-2 transition-colors"
                              title="Gestionar Certificados"
                            >
                              <svg
                                className="w-5 h-5"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.965 11.965 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                                />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                eliminarTaller(taller.id, taller.titulo)
                              }
                              className="text-slate-300 hover:text-rose-500 p-2 transition-colors"
                              title="Eliminar Evento"
                            >
                              <svg
                                className="w-5 h-5"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                />
                              </svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      ) : (
        /* PESTAÑA 2: CERTIFICADOS DE TALLERES Y CONGRESOS */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-1 space-y-6">
            <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
              <h2 className="font-black text-slate-900 flex items-center gap-2">
                <svg
                  className="w-5 h-5 text-teal-600"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
                Seleccionar Evento
              </h2>

              {misTalleres.length === 0 ? (
                <div className="text-sm text-slate-500 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  Aún no has creado ningún taller o congreso. Crea tu primer
                  evento para gestionar los certificados de tus asistentes.
                </div>
              ) : (
                <>
                  <select
                    value={eventoCertId}
                    onChange={(e) => setEventoCertId(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-700 font-bold text-sm"
                  >
                    {misTalleres.map((evt) => (
                      <option key={evt.id} value={evt.id}>
                        {evt.titulo}
                      </option>
                    ))}
                  </select>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                      Horas Académicas del Certificado
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={horasCertificado}
                      onChange={(e) => setHorasCertificado(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-700 font-bold text-sm"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="bg-slate-900 rounded-3xl p-6 shadow-xl text-white">
              <h3 className="font-black text-lg mb-1">Aval Profesional</h3>
              <p className="text-slate-400 text-sm mb-3">
                Los certificados emitidos respaldan la participación con tus
                credenciales registradas en tu Perfil.
              </p>
              <div className="text-xs text-teal-300 font-bold border-t border-white/10 pt-3">
                {emisor.nombre_completo} · {emisor.especialidad}
              </div>
            </div>
          </div>

          <div className="lg:col-span-2">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-full">
              <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                <div>
                  <h2 className="font-black text-slate-900">
                    Asistentes Inscritos
                  </h2>
                  <p className="text-slate-500 text-sm font-medium mt-1">
                    Participantes reales registrados en el evento seleccionado.
                  </p>
                </div>
                <span className="bg-teal-100 text-teal-700 font-black px-3 py-1.5 rounded-lg text-sm">
                  {aprobadosCount} Seleccionados
                </span>
              </div>

              {misTalleres.length === 0 ? (
                <div className="p-14 text-center text-slate-500 text-sm font-medium">
                  Crea un evento primero para ver aquí a tus participantes.
                </div>
              ) : cargandoInscritos ? (
                <div className="p-12 flex justify-center">
                  <div className="w-8 h-8 border-4 border-teal-200 border-t-teal-600 rounded-full animate-spin" />
                </div>
              ) : inscritos.length === 0 ? (
                <div className="p-14 text-center text-slate-500 text-sm font-medium">
                  Todavía no hay asistentes inscritos en este evento.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-white border-b border-slate-100">
                          <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase tracking-wider">
                            Participante
                          </th>
                          <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase tracking-wider text-right">
                            Emitir Certificado
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {inscritos.map((part) => (
                          <tr
                            key={part.id}
                            className={`transition-colors ${part.aprobado ? "bg-teal-50/30" : "hover:bg-slate-50"}`}
                          >
                            <td className="py-4 px-6">
                              <p className="font-bold text-slate-900">
                                {part.nombre}
                              </p>
                              {part.correo && (
                                <p className="text-xs font-medium text-slate-500">
                                  {part.correo}
                                </p>
                              )}
                            </td>
                            <td className="py-4 px-6 text-right">
                              <button
                                type="button"
                                onClick={() => toggleAprobacion(part.id)}
                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${part.aprobado ? "bg-teal-600" : "bg-slate-200"}`}
                              >
                                <span
                                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${part.aprobado ? "translate-x-6" : "translate-x-1"}`}
                                />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="p-6 mt-auto bg-slate-50 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={imprimirCertificadosSeleccionados}
                      disabled={aprobadosCount === 0}
                      className="w-full bg-slate-900 hover:bg-teal-600 text-white font-black py-4 rounded-xl transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Imprimir / Guardar {aprobadosCount} Certificado(s) PDF
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREAR EVENTO */}
      {modalAbierto && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl border border-slate-100 overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50 shrink-0">
              <div>
                <h2 className="text-2xl font-black text-slate-900">
                  Programar Nuevo Evento Médico
                </h2>
                <p className="text-slate-500 text-sm font-medium mt-1">
                  Se publicará en la cartelera de Clinesfera.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalAbierto(false)}
                className="text-slate-400 hover:text-red-500 transition-colors bg-white p-2 rounded-full shadow-sm"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleCrearTaller}
              className="p-6 md:p-8 space-y-6 overflow-y-auto"
            >
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  Título del Evento *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Jornada de Medicina Preventiva"
                  value={nuevoTaller.titulo}
                  onChange={(e) =>
                    setNuevoTaller({ ...nuevoTaller, titulo: e.target.value })
                  }
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-700 font-medium"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  Descripción Completa *
                </label>
                <textarea
                  required
                  rows={4}
                  placeholder="Detalla los objetivos y temario..."
                  value={nuevoTaller.descripcion}
                  onChange={(e) =>
                    setNuevoTaller({
                      ...nuevoTaller,
                      descripcion: e.target.value,
                    })
                  }
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-700 font-medium resize-none"
                ></textarea>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    Tipo de Evento
                  </label>
                  <select
                    value={nuevoTaller.tipo}
                    onChange={(e) =>
                      setNuevoTaller({ ...nuevoTaller, tipo: e.target.value })
                    }
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-700 font-medium"
                  >
                    <option value="Simposio">Simposio / Congreso</option>
                    <option value="Taller Clínico">Taller Clínico</option>
                    <option value="Webinar">Webinar (Conferencia)</option>
                    <option value="Charla Preventiva">Charla Preventiva</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    Modalidad
                  </label>
                  <select
                    value={nuevoTaller.modalidad}
                    onChange={(e) =>
                      setNuevoTaller({
                        ...nuevoTaller,
                        modalidad: e.target.value,
                      })
                    }
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-700 font-medium"
                  >
                    <option value="Virtual">Virtual (Zoom/Meet)</option>
                    <option value="Presencial">Presencial</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    Fecha *
                  </label>
                  <input
                    type="date"
                    required
                    value={nuevoTaller.fecha}
                    onChange={(e) =>
                      setNuevoTaller({ ...nuevoTaller, fecha: e.target.value })
                    }
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-700 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    Hora (Local) *
                  </label>
                  <input
                    type="time"
                    required
                    value={nuevoTaller.hora}
                    onChange={(e) =>
                      setNuevoTaller({ ...nuevoTaller, hora: e.target.value })
                    }
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-700 font-medium"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    Precio de Inscripción (USD)
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0 para evento gratuito"
                    value={nuevoTaller.precio}
                    onChange={(e) =>
                      setNuevoTaller({ ...nuevoTaller, precio: e.target.value })
                    }
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-700 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    Límite de Participantes
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Ej. 30"
                    value={nuevoTaller.limite}
                    onChange={(e) =>
                      setNuevoTaller({ ...nuevoTaller, limite: e.target.value })
                    }
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-700 font-medium"
                  />
                </div>
              </div>
              <div className="flex justify-end pt-6">
                <button
                  type="submit"
                  disabled={guardando}
                  className="bg-teal-600 hover:bg-teal-700 text-white px-8 py-3.5 rounded-xl font-bold transition-all shadow-md disabled:opacity-50 flex items-center justify-center min-w-40"
                >
                  {guardando ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  ) : (
                    "Publicar Evento"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function GestionCongresosMedicoPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center p-12">
          <div className="w-8 h-8 border-4 border-teal-500 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <GestionCongresosMedicoContent />
    </Suspense>
  );
}
