"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { supabase } from "../../../../lib/supabase";
import SelectorCIE10 from "../../../components/SelectorCIE10";

type TabCertificados = "clinico" | "eventos";
type TipoDocumentoPsico =
  | "asistencia"
  | "proceso_terapeutico"
  | "informe_clinico";

interface Participante {
  id: string;
  nombre: string;
  correo: string;
  asistencia: number;
  aprobado: boolean;
}

interface PacienteResumen {
  id: string;
  nombres?: string | null;
  apellidos?: string | null;
  nombre_completo?: string | null;
  identificacion?: string | null;
}

interface PerfilEmisorPsico {
  nombre_completo: string;
  nombre_comercial: string;
  especialidad: string;
  ciudad: string;
  telefono: string;
  color_marca: string;
  cedula: string;
  registro_senescyt: string;
}

function obtenerFechaHoyLocal(): string {
  const ahora = new Date();
  const anio = ahora.getFullYear();
  const mes = String(ahora.getMonth() + 1).padStart(2, "0");
  const dia = String(ahora.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function formatearFechaLarga(yyyyMmDd: string): string {
  if (!yyyyMmDd) return "";
  const d = new Date(`${yyyyMmDd}T12:00:00`);
  if (Number.isNaN(d.getTime())) return yyyyMmDd;
  return d.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function generarCodigoVerificacion(): string {
  const ahora = new Date();
  const ymd = `${ahora.getFullYear()}${String(ahora.getMonth() + 1).padStart(2, "0")}${String(ahora.getDate()).padStart(2, "0")}`;
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `CLN-${ymd}-${random}`;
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

export default function GeneradorCertificadosPage() {
  const [tabActiva, setTabActiva] = useState<TabCertificados>("clinico");

  // ========================================================
  // ESTADO — PESTAÑA 1: CERTIFICADOS E INFORMES CLÍNICOS
  // ========================================================
  const [cargandoClinico, setCargandoClinico] = useState(true);
  const [pacientes, setPacientes] = useState<PacienteResumen[]>([]);
  const [emisor, setEmisor] = useState<PerfilEmisorPsico>({
    nombre_completo: "Psic. Especialista",
    nombre_comercial: "Clinesfera",
    especialidad: "Psicología Clínica",
    ciudad: "Ecuador",
    telefono: "",
    color_marca: "#4f46e5",
    cedula: "",
    registro_senescyt: "",
  });

  const [tipoDoc, setTipoDoc] = useState<TipoDocumentoPsico>("informe_clinico");
  const [pacienteId, setPacienteId] = useState("");
  const [pacienteNombre, setPacienteNombre] = useState("");
  const [pacienteIdentificacion, setPacienteIdentificacion] = useState("");
  const [fechaEmision, setFechaEmision] = useState(obtenerFechaHoyLocal);
  const [horaAtencion, setHoraAtencion] = useState("10:00");
  const [frecuenciaSesiones, setFrecuenciaSesiones] = useState("Semanal");
  const [diagnosticoCie10, setDiagnosticoCie10] = useState("");
  const [detalleTexto, setDetalleTexto] = useState("");
  const [recomendaciones, setRecomendaciones] = useState("");
  const [codigoActual, setCodigoActual] = useState(generarCodigoVerificacion);

  useEffect(() => {
    let activo = true;

    const cargarDatosClinicos = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.user?.id || !activo) return;

        const uid = session.user.id;

        const [resPerfil, resTu] = await Promise.all([
          supabase
            .from("perfil_psicologo")
            .select("*")
            .eq("psicologo_id", uid)
            .maybeSingle(),
          supabase
            .from("tenant_users")
            .select("tenant_id")
            .eq("usuario_id", uid)
            .maybeSingle(),
        ]);

        if (!activo) return;

        if (resPerfil.data) {
          const d = resPerfil.data as Record<string, unknown>;
          const full =
            `${String(d.nombres || "")} ${String(d.apellidos || "")}`.trim();
          const nombreFinal =
            full && !full.toLowerCase().startsWith("psic.")
              ? `Psic. ${full}`
              : full || "Psic. Especialista";

          setEmisor({
            nombre_completo: nombreFinal,
            nombre_comercial: String(d.nombre_comercial || "Clinesfera"),
            especialidad: String(d.especialidad || "Psicología Clínica"),
            ciudad: String(d.ciudad || "Ecuador"),
            telefono: String(d.telefono || ""),
            color_marca: String(d.color_marca || "#4f46e5"),
            cedula: String(d.cedula || ""),
            registro_senescyt: String(d.registro_senescyt || ""),
          });
        }

        if (resTu.data?.tenant_id) {
          const { data: dataPac } = await supabase
            .from("pacientes")
            .select("id, nombres, apellidos, nombre_completo, identificacion")
            .eq("tenant_id", resTu.data.tenant_id)
            .order("apellidos", { ascending: true });
          if (activo && dataPac) setPacientes(dataPac as PacienteResumen[]);
        } else {
          const { data: dataPac } = await supabase
            .from("pacientes")
            .select("id, nombres, apellidos, nombre_completo, identificacion")
            .eq("psicologo_id", uid)
            .order("apellidos", { ascending: true });
          if (activo && dataPac) setPacientes(dataPac as PacienteResumen[]);
        }
      } catch (error) {
        console.error(
          "Error cargando datos para certificados psicológicos:",
          error,
        );
      } finally {
        if (activo) setCargandoClinico(false);
      }
    };

    void cargarDatosClinicos();

    return () => {
      activo = false;
    };
  }, []);

  const manejarSeleccionPaciente = (idSeleccionado: string) => {
    setPacienteId(idSeleccionado);
    const encontrado = pacientes.find((p) => p.id === idSeleccionado);
    if (!encontrado) return;

    const nombre =
      `${encontrado.nombres || ""} ${encontrado.apellidos || ""}`.trim() ||
      encontrado.nombre_completo ||
      "";
    setPacienteNombre(nombre);
    setPacienteIdentificacion(encontrado.identificacion || "");
  };

  const imprimirDocumentoPsicologico = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pacienteNombre.trim()) {
      alert("Ingresa o selecciona el nombre del paciente.");
      return;
    }

    const codigo = generarCodigoVerificacion();
    setCodigoActual(codigo);

    const accentColor = emisor.color_marca || "#4f46e5";
    const fechaLarga = formatearFechaLarga(fechaEmision);
    const idTexto = pacienteIdentificacion.trim() || "No registrada";
    const nombrePac = pacienteNombre.trim();

    const credenciales = [
      emisor.registro_senescyt
        ? `Reg. SENESCYT: ${escaparHtml(emisor.registro_senescyt)}`
        : "",
      emisor.cedula ? `C.I.: ${escaparHtml(emisor.cedula)}` : "",
    ]
      .filter(Boolean)
      .join(" &nbsp;|&nbsp; ");

    let tituloDoc = "CERTIFICADO DE ASISTENCIA";
    let cuerpoHtml = "";

    if (tipoDoc === "asistencia") {
      tituloDoc = "CERTIFICADO DE ASISTENCIA A SESIÓN";
      cuerpoHtml = `
        <p>Por medio de la presente certifico que <strong>${escaparHtml(nombrePac)}</strong>, con documento de identidad N.º <strong>${escaparHtml(idTexto)}</strong>, asistió a su sesión psicológica el día <strong>${escaparHtml(fechaLarga)}</strong>${horaAtencion.trim() ? ` a las <strong>${escaparHtml(horaAtencion.trim())}</strong>` : ""}.</p>
        ${detalleTexto.trim() ? `<p><strong>Observaciones:</strong><br/>${escaparHtml(detalleTexto.trim())}</p>` : ""}
        <p>Se extiende la presente constancia a petición de la parte interesada para los fines justificativos correspondientes.</p>
      `;
    } else if (tipoDoc === "proceso_terapeutico") {
      tituloDoc = "CONSTANCIA DE PROCESO TERAPÉUTICO";
      cuerpoHtml = `
        <p>Certifico que <strong>${escaparHtml(nombrePac)}</strong>, identificado(a) con N.º <strong>${escaparHtml(idTexto)}</strong>, se encuentra asistiendo de manera regular a proceso de atención psicológica bajo mi seguimiento clínico con frecuencia <strong>${escaparHtml(frecuenciaSesiones.trim() || "regular")}</strong>.</p>
        ${detalleTexto.trim() ? `<p><strong>Detalle y Alcance:</strong><br/>${escaparHtml(detalleTexto.trim())}</p>` : ""}
        ${recomendaciones.trim() ? `<p><strong>Recomendaciones:</strong><br/>${escaparHtml(recomendaciones.trim())}</p>` : ""}
        <p>Esta constancia se emite resguardando el secreto profesional y la confidencialidad de la información clínica.</p>
      `;
    } else {
      tituloDoc = "INFORME Y DERIVACIÓN CLÍNICA";
      cuerpoHtml = `
        <div class="patient-grid">
          <div><strong>Paciente:</strong> ${escaparHtml(nombrePac)}</div>
          <div><strong>Cédula / ID:</strong> ${escaparHtml(idTexto)}</div>
          <div><strong>Fecha de emisión:</strong> ${escaparHtml(fechaLarga)}</div>
        </div>
        ${diagnosticoCie10.trim() ? `<div class="box"><strong>Valoración / Impresión Clínica (CIE-10):</strong><br/>${escaparHtml(diagnosticoCie10.trim())}</div>` : ""}
        ${detalleTexto.trim() ? `<p><strong>Síntesis Clínica:</strong><br/>${escaparHtml(detalleTexto.trim())}</p>` : ""}
        ${recomendaciones.trim() ? `<p><strong>Recomendaciones / Motivo de Derivación:</strong><br/>${escaparHtml(recomendaciones.trim())}</p>` : ""}
      `;
    }

    const html = `
      <!DOCTYPE html>
      <html lang="es">
        <head>
          <meta charset="utf-8" />
          <title>${tituloDoc} - ${escaparHtml(nombrePac)}</title>
          <style>
            @page { margin: 28px; }
            body { font-family: Helvetica, Arial, sans-serif; color: #0f172a; font-size: 13.5px; line-height: 1.65; padding: 20px; max-width: 780px; margin: 0 auto; }
            .header { border-bottom: 3px solid ${accentColor}; padding-bottom: 14px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
            .brand { font-size: 21px; font-weight: 800; color: ${accentColor}; margin: 0; }
            .prof-meta { font-size: 12px; color: #334155; margin-top: 4px; }
            .doc-code { text-align: right; font-size: 11.5px; color: #64748b; white-space: nowrap; }
            .doc-title { text-align: center; font-size: 17px; font-weight: 800; letter-spacing: 0.8px; color: #0f172a; background: #f8fafc; border: 1px solid #e2e8f0; padding: 11px 16px; border-radius: 8px; margin-bottom: 22px; }
            .patient-grid { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 15px; margin-bottom: 18px; font-size: 12.5px; }
            .patient-grid div { margin-bottom: 4px; }
            .box { background: #f8fafc; border-left: 4px solid ${accentColor}; padding: 12px 15px; border-radius: 6px; margin: 16px 0; }
            .signature-block { margin-top: 64px; text-align: center; }
            .sig-line { width: 250px; border-top: 1.5px solid #334155; margin: 0 auto 8px auto; }
            .sig-name { font-weight: 800; font-size: 14.5px; color: #0f172a; }
            .sig-sub { font-size: 11.5px; color: #475569; }
            .footer { margin-top: 42px; padding-top: 10px; border-top: 1px solid #e2e8f0; font-size: 10.5px; color: #94a3b8; text-align: center; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="brand">${escaparHtml(emisor.nombre_comercial)}</h1>
              <div class="prof-meta">
                <strong>${escaparHtml(emisor.nombre_completo)}</strong> • ${escaparHtml(emisor.especialidad)}<br/>
                ${credenciales ? `${credenciales}<br/>` : ""}
                ${escaparHtml(emisor.ciudad)}${emisor.telefono ? ` • Tel: ${escaparHtml(emisor.telefono)}` : ""}
              </div>
            </div>
            <div class="doc-code">
              <strong>Fecha:</strong> ${escaparHtml(fechaEmision)}<br/>
              <strong>Código:</strong> ${escaparHtml(codigo)}
            </div>
          </div>

          <div class="doc-title">${tituloDoc}</div>
          ${cuerpoHtml}

          <div class="signature-block">
            <div class="sig-line"></div>
            <div class="sig-name">${escaparHtml(emisor.nombre_completo)}</div>
            <div class="sig-sub">${escaparHtml(emisor.especialidad)}</div>
            ${credenciales ? `<div class="sig-sub">${credenciales}</div>` : ""}
          </div>

          <div class="footer">
            Documento emitido digitalmente a través de Clinesfera • Código de verificación: ${escaparHtml(codigo)}
          </div>
          <script>
            window.onload = function() { window.print(); };
          </script>
        </body>
      </html>
    `;

    const win = window.open("", "_blank", "width=900,height=720");
    if (!win) {
      alert(
        "El navegador bloqueó la ventana emergente. Permite ventanas emergentes para imprimir o guardar el PDF.",
      );
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  // ========================================================
  // ESTADO — PESTAÑA 2: TALLERES Y SEMINARIOS (ORIGINAL)
  // ========================================================
  const [eventoSeleccionado, setEventoSeleccionado] = useState("evt-1");
  const [generando, setGenerando] = useState(false);
  const [exito, setExito] = useState(false);

  // MOCK: Eventos dictados por el psicólogo (Punto 5 del manifiesto)
  const eventosDictados = [
    {
      id: "evt-1",
      titulo: "Taller Práctico: Evaluación Psicológica Infantil",
      horas: 20,
    },
    { id: "evt-2", titulo: "Seminario sobre Regulación Emocional", horas: 10 },
  ];

  // MOCK: Lista de participantes inscritos en el evento seleccionado
  const [participantes, setParticipantes] = useState<Participante[]>([
    {
      id: "usr-1",
      nombre: "Ana Torres",
      correo: "ana.torres@email.com",
      asistencia: 100,
      aprobado: true,
    },
    {
      id: "usr-2",
      nombre: "Luis Paz",
      correo: "lpaz@email.com",
      asistencia: 80,
      aprobado: true,
    },
    {
      id: "usr-3",
      nombre: "Carlos Ruiz",
      correo: "cruiz99@email.com",
      asistencia: 40,
      aprobado: false,
    },
  ]);

  const toggleAprobacion = (id: string) => {
    setParticipantes(
      participantes.map((p) =>
        p.id === id ? { ...p, aprobado: !p.aprobado } : p,
      ),
    );
  };

  const handleGenerarLote = (e: React.FormEvent) => {
    e.preventDefault();
    setGenerando(true);

    // Simulamos la llamada al API que creamos anteriormente (/api/certificados/generar)
    setTimeout(() => {
      setGenerando(false);
      setExito(true);

      // Reiniciar mensaje de éxito después de 4 segundos
      setTimeout(() => setExito(false), 4000);
    }, 2000);
  };

  const aprobadosCount = participantes.filter((p) => p.aprobado).length;

  return (
    <div className="w-full max-w-6xl mx-auto p-6 md:p-10 animate-in fade-in duration-500 pb-20">
      {/* 1. CABECERA */}
      <div className="mb-8 border-b border-slate-200 pb-6">
        <Link
          href="/dashboard-psicologo"
          className="inline-flex items-center gap-2 text-indigo-600 font-bold text-sm hover:text-indigo-800 transition-colors mb-4 bg-indigo-50 px-3 py-1.5 rounded-lg border border-indigo-100"
        >
          <span aria-hidden="true">&larr;</span> Volver a mi Dashboard
        </Link>
        <h1 className="text-3xl md:text-4xl font-black text-slate-900 mb-2 tracking-tight">
          Emisión de Certificados e Informes
        </h1>
        <p className="text-slate-500 font-medium text-base md:text-lg">
          Emite constancias, certificados de asistencia e informes clínicos con
          catálogo CIE-10 o certificados para tus talleres y seminarios.
        </p>

        {/* PESTAÑAS */}
        <div className="flex flex-wrap gap-2 mt-6">
          <button
            type="button"
            onClick={() => setTabActiva("clinico")}
            className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all border ${
              tabActiva === "clinico"
                ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            Certificados e Informes (CIE-10)
          </button>
          <button
            type="button"
            onClick={() => setTabActiva("eventos")}
            className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all border ${
              tabActiva === "eventos"
                ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            Talleres y Seminarios
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* PESTAÑA 1: CERTIFICADOS E INFORMES CLÍNICOS (CIE-10)      */}
      {/* ======================================================== */}
      {tabActiva === "clinico" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={imprimirDocumentoPsicologico}
            className="lg:col-span-7 bg-white rounded-3xl p-6 md:p-7 border border-slate-200 shadow-sm space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { key: "informe_clinico", label: "Informe / Derivación" },
                  { key: "proceso_terapeutico", label: "Constancia Proceso" },
                  { key: "asistencia", label: "Asistencia Sesión" },
                ] as const
              ).map((op) => (
                <button
                  key={op.key}
                  type="button"
                  onClick={() => setTipoDoc(op.key)}
                  className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold border transition-all ${
                    tipoDoc === op.key
                      ? "bg-indigo-50 border-indigo-600 text-indigo-800"
                      : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {op.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Paciente Registrado (Opcional)
              </label>
              <select
                value={pacienteId}
                onChange={(e) => manejarSeleccionPaciente(e.target.value)}
                disabled={cargandoClinico}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 font-bold text-sm"
              >
                <option value="">
                  {cargandoClinico
                    ? "Cargando pacientes..."
                    : "-- Seleccionar del directorio o llenar manualmente --"}
                </option>
                {pacientes.map((p) => {
                  const nombre =
                    `${p.nombres || ""} ${p.apellidos || ""}`.trim() ||
                    p.nombre_completo ||
                    "Paciente";
                  return (
                    <option key={p.id} value={p.id}>
                      {nombre}
                      {p.identificacion ? ` — ${p.identificacion}` : ""}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  Nombre Completo del Paciente *
                </label>
                <input
                  type="text"
                  required
                  value={pacienteNombre}
                  onChange={(e) => setPacienteNombre(e.target.value)}
                  placeholder="Ej. Ana María Gómez"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 font-medium text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  Cédula / Pasaporte
                </label>
                <input
                  type="text"
                  value={pacienteIdentificacion}
                  onChange={(e) => setPacienteIdentificacion(e.target.value)}
                  placeholder="Ej. 1002345678"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 font-medium text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  Fecha de Emisión *
                </label>
                <input
                  type="date"
                  required
                  value={fechaEmision}
                  onChange={(e) => setFechaEmision(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 font-medium text-sm"
                />
              </div>

              {tipoDoc === "asistencia" && (
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    Hora de Sesión
                  </label>
                  <input
                    type="time"
                    value={horaAtencion}
                    onChange={(e) => setHoraAtencion(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 font-medium text-sm"
                  />
                </div>
              )}

              {tipoDoc === "proceso_terapeutico" && (
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    Frecuencia de Sesiones
                  </label>
                  <input
                    type="text"
                    value={frecuenciaSesiones}
                    onChange={(e) => setFrecuenciaSesiones(e.target.value)}
                    placeholder="Ej. Semanal / Quincenal"
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 font-medium text-sm"
                  />
                </div>
              )}
            </div>

            {tipoDoc === "informe_clinico" && (
              <SelectorCIE10
                label="Valoración / Impresión Clínica (CIE-10)"
                value={diagnosticoCie10}
                onChange={setDiagnosticoCie10}
                rol="psicologo"
                placeholder="Ej. F41.1 - Trastorno de ansiedad generalizada"
                helperText="Filtra primero en Salud Mental (Capítulo F y factores psicosociales) con acceso al catálogo completo."
              />
            )}

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                {tipoDoc === "informe_clinico"
                  ? "Síntesis Clínica"
                  : tipoDoc === "proceso_terapeutico"
                    ? "Detalle y Alcance"
                    : "Observaciones"}
              </label>
              <textarea
                rows={3}
                value={detalleTexto}
                onChange={(e) => setDetalleTexto(e.target.value)}
                placeholder="Describe los detalles relevantes que deben constar en el documento..."
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 text-sm resize-none"
              />
            </div>

            {tipoDoc !== "asistencia" && (
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  {tipoDoc === "informe_clinico"
                    ? "Recomendaciones / Motivo de Derivación"
                    : "Recomendaciones"}
                </label>
                <textarea
                  rows={2}
                  value={recomendaciones}
                  onChange={(e) => setRecomendaciones(e.target.value)}
                  placeholder="Indicaciones terapéuticas, continuidad del proceso o derivación interdisciplinaria..."
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 text-sm resize-none"
                />
              </div>
            )}

            <button
              type="submit"
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-black py-4 rounded-xl shadow-md transition-all flex items-center justify-center gap-2"
            >
              Imprimir / Guardar Documento PDF
            </button>
          </form>

          {/* VISTA PREVIA EN VIVO */}
          <div className="lg:col-span-5">
            <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm sticky top-6">
              <div className="flex items-start justify-between border-b-2 border-indigo-600 pb-4 mb-5 gap-3">
                <div>
                  <h2 className="text-lg font-black text-indigo-700 leading-tight">
                    {emisor.nombre_comercial}
                  </h2>
                  <p className="text-xs font-bold text-slate-700 mt-0.5">
                    {emisor.nombre_completo} • {emisor.especialidad}
                  </p>
                  {(emisor.registro_senescyt || emisor.cedula) && (
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {[
                        emisor.registro_senescyt
                          ? `SENESCYT: ${emisor.registro_senescyt}`
                          : "",
                        emisor.cedula ? `C.I.: ${emisor.cedula}` : "",
                      ]
                        .filter(Boolean)
                        .join(" | ")}
                    </p>
                  )}
                </div>
                <div className="text-right text-[11px] text-slate-500 shrink-0">
                  <p className="font-bold">{fechaEmision}</p>
                  <p>{codigoActual}</p>
                </div>
              </div>

              <div className="text-center text-xs font-black tracking-wider text-slate-800 bg-slate-50 border border-slate-200 rounded-lg py-2 mb-4 uppercase">
                {tipoDoc === "asistencia"
                  ? "Certificado de Asistencia"
                  : tipoDoc === "proceso_terapeutico"
                    ? "Constancia de Proceso Terapéutico"
                    : "Informe y Derivación Clínica"}
              </div>

              <div className="text-xs text-slate-700 leading-relaxed space-y-3">
                {tipoDoc === "asistencia" && (
                  <p>
                    Certifico que{" "}
                    <strong className="text-slate-900">
                      {pacienteNombre.trim() || "[Nombre del paciente]"}
                    </strong>
                    , con documento N.º{" "}
                    <strong className="text-slate-900">
                      {pacienteIdentificacion.trim() || "—"}
                    </strong>
                    , asistió a su sesión psicológica el{" "}
                    {formatearFechaLarga(fechaEmision)} a las {horaAtencion}.
                  </p>
                )}

                {tipoDoc === "proceso_terapeutico" && (
                  <p>
                    Certifico que{" "}
                    <strong className="text-slate-900">
                      {pacienteNombre.trim() || "[Nombre del paciente]"}
                    </strong>
                    , con documento N.º{" "}
                    <strong className="text-slate-900">
                      {pacienteIdentificacion.trim() || "—"}
                    </strong>
                    , asiste de manera regular a proceso de atención psicológica
                    con frecuencia{" "}
                    <strong>{frecuenciaSesiones.trim() || "regular"}</strong>.
                  </p>
                )}

                {tipoDoc === "informe_clinico" && (
                  <>
                    <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-1">
                      <p>
                        <strong>Paciente:</strong>{" "}
                        {pacienteNombre.trim() || "—"}
                      </p>
                      <p>
                        <strong>Cédula / ID:</strong>{" "}
                        {pacienteIdentificacion.trim() || "—"}
                      </p>
                      <p>
                        <strong>Fecha:</strong>{" "}
                        {formatearFechaLarga(fechaEmision)}
                      </p>
                    </div>

                    {diagnosticoCie10.trim() && (
                      <div className="bg-indigo-50/70 border-l-4 border-indigo-600 p-3 rounded-r-lg">
                        <p className="font-bold text-slate-900">
                          Valoración / Impresión Clínica (CIE-10):
                        </p>
                        <p className="text-indigo-900 font-semibold mt-0.5">
                          {diagnosticoCie10}
                        </p>
                      </div>
                    )}
                  </>
                )}

                {detalleTexto.trim() && (
                  <p className="whitespace-pre-wrap">
                    <strong>
                      {tipoDoc === "informe_clinico"
                        ? "Síntesis Clínica:"
                        : "Observaciones:"}
                    </strong>{" "}
                    {detalleTexto}
                  </p>
                )}

                {tipoDoc !== "asistencia" && recomendaciones.trim() && (
                  <p className="whitespace-pre-wrap">
                    <strong>Recomendaciones:</strong> {recomendaciones}
                  </p>
                )}
              </div>

              <div className="mt-10 pt-4 text-center">
                <div className="w-44 border-t border-slate-400 mx-auto mb-2" />
                <p className="text-xs font-black text-slate-900">
                  {emisor.nombre_completo}
                </p>
                <p className="text-[11px] text-slate-500">
                  {emisor.especialidad}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PESTAÑA 2: TALLERES Y SEMINARIOS (ORIGINAL)               */}
      {/* ======================================================== */}
      {tabActiva === "eventos" && (
        <>
          {exito && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 p-4 rounded-2xl mb-8 flex items-center gap-3 shadow-sm animate-in slide-in-from-top-4">
              <div className="w-8 h-8 bg-emerald-100 rounded-full flex items-center justify-center shrink-0">
                <svg
                  className="w-5 h-5 text-emerald-600"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2.5}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              </div>
              <div>
                <p className="font-bold">¡Lote Generado con Éxito!</p>
                <p className="text-sm">
                  Se han emitido {aprobadosCount} certificados y se notificó a
                  los participantes por correo y plataforma.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* PANEL IZQUIERDO: Configuración */}
            <div className="lg:col-span-1 space-y-6">
              <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
                <h2 className="font-black text-slate-900 mb-4 flex items-center gap-2">
                  <svg
                    className="w-5 h-5 text-indigo-500"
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
                <select
                  value={eventoSeleccionado}
                  onChange={(e) => setEventoSeleccionado(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-slate-700 font-bold text-sm"
                >
                  {eventosDictados.map((evt) => (
                    <option key={evt.id} value={evt.id}>
                      {evt.titulo}
                    </option>
                  ))}
                </select>
              </div>

              <div className="bg-slate-900 rounded-3xl p-6 shadow-xl text-white">
                <h3 className="font-black text-lg mb-1">Diseño Premium</h3>
                <p className="text-slate-400 text-sm mb-6">
                  El sistema aplicará la firma digital registrada en tu perfil.
                </p>

                <div className="aspect-[1.414/1] bg-linear-to-br from-indigo-900 to-slate-900 rounded-xl p-2 border border-white/20 mb-4 relative overflow-hidden">
                  <div className="absolute inset-0 flex items-center justify-center opacity-10">
                    <div className="w-24 h-24 border-8 border-white rounded-full"></div>
                  </div>
                  <div className="w-full h-full border border-white/30 rounded-lg p-3 flex flex-col items-center justify-center text-center">
                    <div className="w-6 h-6 bg-white/20 rounded-full flex items-center justify-center text-[8px] mb-2">
                      Ψ
                    </div>
                    <div className="w-3/4 h-2 bg-white/20 rounded-full mb-2"></div>
                    <div className="w-1/2 h-1 bg-white/10 rounded-full"></div>
                  </div>
                </div>
              </div>
            </div>

            {/* PANEL DERECHO: Auditoría de Asistentes */}
            <div className="lg:col-span-2">
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-full">
                <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                  <div>
                    <h2 className="font-black text-slate-900">
                      Auditoría de Asistentes
                    </h2>
                    <p className="text-slate-500 text-sm font-medium mt-1">
                      Marca a quienes cumplieron los requisitos.
                    </p>
                  </div>
                  <span className="bg-indigo-100 text-indigo-700 font-black px-3 py-1.5 rounded-lg text-sm">
                    {aprobadosCount} Aprobados
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-white border-b border-slate-100">
                        <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase tracking-wider">
                          Participante
                        </th>
                        <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase tracking-wider">
                          % Asistencia
                        </th>
                        <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase tracking-wider text-right">
                          Emitir Certificado
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {participantes.map((part) => (
                        <tr
                          key={part.id}
                          className={`transition-colors ${part.aprobado ? "bg-indigo-50/30" : "hover:bg-slate-50"}`}
                        >
                          <td className="py-4 px-6">
                            <p className="font-bold text-slate-900">
                              {part.nombre}
                            </p>
                            <p className="text-xs font-medium text-slate-500">
                              {part.correo}
                            </p>
                          </td>
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-3">
                              <div className="w-full max-w-100px h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${part.asistencia >= 80 ? "bg-emerald-500" : "bg-rose-500"}`}
                                  style={{ width: `${part.asistencia}%` }}
                                ></div>
                              </div>
                              <span
                                className={`text-xs font-bold ${part.asistencia >= 80 ? "text-emerald-600" : "text-rose-600"}`}
                              >
                                {part.asistencia}%
                              </span>
                            </div>
                          </td>
                          <td className="py-4 px-6 text-right">
                            <button
                              onClick={() => toggleAprobacion(part.id)}
                              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${part.aprobado ? "bg-indigo-600" : "bg-slate-200"}`}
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
                    onClick={handleGenerarLote}
                    disabled={generando || aprobadosCount === 0}
                    className="w-full bg-slate-900 hover:bg-indigo-600 text-white font-black py-4 rounded-xl transition-all shadow-md flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {generando ? (
                      <>
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        Procesando Firmas y PDFs...
                      </>
                    ) : (
                      <>
                        <svg
                          className="w-5 h-5"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2.5}
                            d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.965 11.965 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                          />
                        </svg>
                        Emitir {aprobadosCount} Certificado(s)
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
