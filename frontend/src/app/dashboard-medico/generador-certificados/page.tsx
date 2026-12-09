"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { supabase } from "../../../../lib/supabase";
import SelectorCIE10 from "../../../components/SelectorCIE10";

type TipoCertificadoClinico = "certificado_medico" | "asistencia";

interface PacienteResumen {
  id: string;
  nombres?: string | null;
  apellidos?: string | null;
  nombre_completo?: string | null;
  identificacion?: string | null;
}

interface PerfilEmisor {
  nombre_completo: string;
  nombre_comercial: string;
  especialidad: string;
  ciudad: string;
  telefono: string;
  color_marca: string;
  registro_senescyt: string;
  codigo_msp: string;
}

function obtenerFechaHoyLocal(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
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

export default function GeneradorCertificadosMedicoPage() {
  const [cargandoClinico, setCargandoClinico] = useState(true);
  const [pacientes, setPacientes] = useState<PacienteResumen[]>([]);
  const [emisor, setEmisor] = useState<PerfilEmisor>({
    nombre_completo: "Dr. Especialista",
    nombre_comercial: "Clinesfera",
    especialidad: "Medicina General",
    ciudad: "Ecuador",
    telefono: "",
    color_marca: "#0d9488",
    registro_senescyt: "",
    codigo_msp: "",
  });

  const [tipoClinico, setTipoClinico] =
    useState<TipoCertificadoClinico>("certificado_medico");
  const [pacienteId, setPacienteId] = useState("");
  const [pacienteNombre, setPacienteNombre] = useState("");
  const [pacienteIdentificacion, setPacienteIdentificacion] = useState("");
  const [fechaEmision, setFechaEmision] = useState(obtenerFechaHoyLocal);
  const [horaAtencion, setHoraAtencion] = useState("10:00");
  const [diagnosticoCie10, setDiagnosticoCie10] = useState("");
  const [diasReposo, setDiasReposo] = useState("2");
  const [observaciones, setObservaciones] = useState("");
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
            .from("perfil_medico")
            .select("*")
            .eq("medico_id", uid)
            .maybeSingle(),
          supabase
            .from("tenant_users")
            .select("tenant_id")
            .eq("usuario_id", uid)
            .limit(1)
            .maybeSingle(),
        ]);

        if (!activo) return;

        if (resPerfil.data) {
          const d = resPerfil.data as Record<string, unknown>;
          const full =
            `${String(d.nombres || "")} ${String(d.apellidos || "")}`.trim();
          const nombreFinal =
            full &&
            !full.toLowerCase().startsWith("dr.") &&
            !full.toLowerCase().startsWith("dra.")
              ? `Dr. ${full}`
              : full || "Dr. Especialista";

          setEmisor({
            nombre_completo: nombreFinal,
            nombre_comercial: String(d.nombre_comercial || "Clinesfera"),
            especialidad: String(d.especialidad || "Medicina General"),
            ciudad: String(d.ciudad || "Ecuador"),
            telefono: String(d.telefono || ""),
            color_marca: String(d.color_marca || "#0d9488"),
            registro_senescyt: String(d.registro_senescyt || ""),
            codigo_msp: String(d.codigo_msp || ""),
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
            .eq("medico_id", uid)
            .order("apellidos", { ascending: true });
          if (activo && dataPac) setPacientes(dataPac as PacienteResumen[]);
        }
      } catch (error) {
        console.error(
          "Error cargando datos para certificados clínicos:",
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

  const imprimirCertificadoClinico = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pacienteNombre.trim()) {
      alert("Ingresa o selecciona el nombre del paciente.");
      return;
    }

    const codigo = generarCodigoVerificacion();
    setCodigoActual(codigo);

    const accentColor = emisor.color_marca || "#0d9488";
    const fechaLarga = formatearFechaLarga(fechaEmision);
    const idTexto = pacienteIdentificacion.trim() || "No registrada";
    const credenciales = [
      emisor.registro_senescyt
        ? `Reg. SENESCYT: ${escaparHtml(emisor.registro_senescyt)}`
        : "",
      emisor.codigo_msp ? `Código MSP: ${escaparHtml(emisor.codigo_msp)}` : "",
    ]
      .filter(Boolean)
      .join(" &nbsp;|&nbsp; ");

    const diasNum = parseInt(diasReposo.trim(), 10);
    const tituloDoc =
      tipoClinico === "certificado_medico"
        ? "CERTIFICADO MÉDICO"
        : "CERTIFICADO DE ASISTENCIA A CONSULTA";

    const cuerpoHtml =
      tipoClinico === "certificado_medico"
        ? `
          <p>Certifico que el/la paciente <strong>${escaparHtml(pacienteNombre.trim())}</strong>, portador(a) del documento de identidad N.º <strong>${escaparHtml(idTexto)}</strong>, fue evaluado(a) en consulta médica el día <strong>${escaparHtml(fechaLarga)}</strong>.</p>
          ${diagnosticoCie10.trim() ? `<div class="box"><strong>Impresión Diagnóstica (CIE-10):</strong><br/>${escaparHtml(diagnosticoCie10.trim())}</div>` : ""}
          ${!Number.isNaN(diasNum) && diasNum > 0 ? `<p>Se prescribe <strong>reposo médico por ${diasNum} día(s)</strong> a partir del ${escaparHtml(fechaLarga)}.</p>` : ""}
          ${observaciones.trim() ? `<p><strong>Observaciones Clínicas:</strong><br/>${escaparHtml(observaciones.trim())}</p>` : ""}
          ${recomendaciones.trim() ? `<p><strong>Recomendaciones:</strong><br/>${escaparHtml(recomendaciones.trim())}</p>` : ""}
          <p>Es todo cuanto puedo certificar en honor a la verdad para los fines pertinentes que el/la interesado(a) considere.</p>
        `
        : `
          <p>Por medio de la presente certifico que <strong>${escaparHtml(pacienteNombre.trim())}</strong>, con documento de identidad N.º <strong>${escaparHtml(idTexto)}</strong>, asistió a consulta médica el día <strong>${escaparHtml(fechaLarga)}</strong>${horaAtencion.trim() ? ` a las <strong>${escaparHtml(horaAtencion.trim())}</strong>` : ""}.</p>
          ${observaciones.trim() ? `<p><strong>Observaciones:</strong><br/>${escaparHtml(observaciones.trim())}</p>` : ""}
          <p>Se extiende la presente constancia a petición de la parte interesada para los fines justificativos correspondientes.</p>
        `;

    const html = `
      <!DOCTYPE html>
      <html lang="es">
        <head>
          <meta charset="utf-8" />
          <title>${tituloDoc} - ${escaparHtml(pacienteNombre.trim())}</title>
          <style>
            @page { margin: 28px; }
            body { font-family: Helvetica, Arial, sans-serif; color: #0f172a; font-size: 13.5px; line-height: 1.65; padding: 20px; max-width: 780px; margin: 0 auto; }
            .header { border-bottom: 3px solid ${accentColor}; padding-bottom: 14px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
            .brand { font-size: 21px; font-weight: 800; color: ${accentColor}; margin: 0; }
            .prof-meta { font-size: 12px; color: #334155; margin-top: 4px; }
            .doc-code { text-align: right; font-size: 11.5px; color: #64748b; white-space: nowrap; }
            .doc-title { text-align: center; font-size: 17px; font-weight: 800; letter-spacing: 0.8px; color: #0f172a; background: #f8fafc; border: 1px solid #e2e8f0; padding: 11px 16px; border-radius: 8px; margin-bottom: 22px; }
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

  const diasReposoNum = parseInt(diasReposo.trim(), 10);

  return (
    <div className="w-full max-w-6xl mx-auto p-6 md:p-10 animate-in fade-in duration-500 pb-20">
      <div className="mb-8 border-b border-slate-200 pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <Link
            href="/dashboard-medico"
            className="inline-flex items-center gap-2 text-teal-600 font-bold text-sm hover:text-teal-800 transition-colors mb-4 bg-teal-50 px-3 py-1.5 rounded-lg border border-teal-100"
          >
            <span aria-hidden="true">&larr;</span> Volver a mi Dashboard
          </Link>
          <h1 className="text-3xl md:text-4xl font-black text-slate-900 mb-2 tracking-tight">
            Emisión de Certificados Médicos
          </h1>
          <p className="text-slate-500 font-medium text-base md:text-lg">
            Emite certificados clínicos con diagnóstico CIE-10 oficial y
            constancias de asistencia para tus pacientes.
          </p>
        </div>

        <Link
          href="/dashboard-medico/talleres?tab=certificados"
          className="text-xs font-bold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-4 py-2.5 rounded-xl transition-colors shrink-0 w-fit"
        >
          Certificados de Congresos y Eventos →
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <form
          onSubmit={imprimirCertificadoClinico}
          className="lg:col-span-7 bg-white rounded-3xl p-6 md:p-7 border border-slate-200 shadow-sm space-y-5"
        >
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTipoClinico("certificado_medico")}
              className={`flex-1 py-2.5 px-4 rounded-xl text-sm font-bold border transition-all ${
                tipoClinico === "certificado_medico"
                  ? "bg-teal-50 border-teal-600 text-teal-800"
                  : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              Certificado Médico / Reposo
            </button>
            <button
              type="button"
              onClick={() => setTipoClinico("asistencia")}
              className={`flex-1 py-2.5 px-4 rounded-xl text-sm font-bold border transition-all ${
                tipoClinico === "asistencia"
                  ? "bg-teal-50 border-teal-600 text-teal-800"
                  : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              Certificado de Asistencia
            </button>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Paciente Registrado (Opcional)
            </label>
            <select
              value={pacienteId}
              onChange={(e) => manejarSeleccionPaciente(e.target.value)}
              disabled={cargandoClinico}
              className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-800 font-bold text-sm"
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
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-800 font-medium text-sm"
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
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-800 font-medium text-sm"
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
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-800 font-medium text-sm"
              />
            </div>

            {tipoClinico === "certificado_medico" ? (
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  Días de Reposo (0 si no aplica)
                </label>
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={diasReposo}
                  onChange={(e) => setDiasReposo(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-800 font-medium text-sm"
                />
              </div>
            ) : (
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  Hora de Atención
                </label>
                <input
                  type="time"
                  value={horaAtencion}
                  onChange={(e) => setHoraAtencion(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-800 font-medium text-sm"
                />
              </div>
            )}
          </div>

          {tipoClinico === "certificado_medico" && (
            <SelectorCIE10
              label="Diagnóstico / Código CIE-10"
              value={diagnosticoCie10}
              onChange={setDiagnosticoCie10}
              rol="medico"
              placeholder="Ej. J00 - Rinofaringitis aguda [resfriado común]"
              helperText="Busca en los 11,052 códigos oficiales de la OPS/OMS."
            />
          )}

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Observaciones Clínicas
            </label>
            <textarea
              rows={3}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Detalle relevante de la valoración o atención realizada..."
              className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-800 text-sm resize-none"
            />
          </div>

          {tipoClinico === "certificado_medico" && (
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Recomendaciones
              </label>
              <textarea
                rows={2}
                value={recomendaciones}
                onChange={(e) => setRecomendaciones(e.target.value)}
                placeholder="Reposo relativo, hidratación, control en 72 horas..."
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-800 text-sm resize-none"
              />
            </div>
          )}

          <button
            type="submit"
            className="w-full bg-teal-600 hover:bg-teal-700 text-white font-black py-4 rounded-xl shadow-md transition-all flex items-center justify-center gap-2"
          >
            Imprimir / Guardar Certificado PDF
          </button>
        </form>

        {/* VISTA PREVIA EN VIVO */}
        <div className="lg:col-span-5">
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm sticky top-6">
            <div className="flex items-center justify-between border-b-2 border-teal-600 pb-4 mb-5">
              <div>
                <h2 className="text-lg font-black text-teal-700 leading-tight">
                  {emisor.nombre_comercial}
                </h2>
                <p className="text-xs font-bold text-slate-700 mt-0.5">
                  {emisor.nombre_completo} • {emisor.especialidad}
                </p>
                {(emisor.registro_senescyt || emisor.codigo_msp) && (
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {[
                      emisor.registro_senescyt
                        ? `SENESCYT: ${emisor.registro_senescyt}`
                        : "",
                      emisor.codigo_msp ? `MSP: ${emisor.codigo_msp}` : "",
                    ]
                      .filter(Boolean)
                      .join(" | ")}
                  </p>
                )}
              </div>
              <div className="text-right text-[11px] text-slate-500">
                <p className="font-bold">{fechaEmision}</p>
                <p>{codigoActual}</p>
              </div>
            </div>

            <div className="text-center text-xs font-black tracking-wider text-slate-800 bg-slate-50 border border-slate-200 rounded-lg py-2 mb-4 uppercase">
              {tipoClinico === "certificado_medico"
                ? "Certificado Médico"
                : "Certificado de Asistencia"}
            </div>

            <div className="text-xs text-slate-700 leading-relaxed space-y-3">
              <p>
                Certifico que el/la paciente{" "}
                <strong className="text-slate-900">
                  {pacienteNombre.trim() || "[Nombre del paciente]"}
                </strong>
                , con documento N.º{" "}
                <strong className="text-slate-900">
                  {pacienteIdentificacion.trim() || "—"}
                </strong>
                ,{" "}
                {tipoClinico === "certificado_medico"
                  ? `fue evaluado(a) en consulta médica el ${formatearFechaLarga(fechaEmision)}.`
                  : `asistió a consulta médica el ${formatearFechaLarga(fechaEmision)} a las ${horaAtencion}.`}
              </p>

              {tipoClinico === "certificado_medico" &&
                diagnosticoCie10.trim() && (
                  <div className="bg-teal-50/70 border-l-4 border-teal-600 p-3 rounded-r-lg">
                    <p className="font-bold text-slate-900">
                      Impresión Diagnóstica (CIE-10):
                    </p>
                    <p className="text-teal-900 font-semibold mt-0.5">
                      {diagnosticoCie10}
                    </p>
                  </div>
                )}

              {tipoClinico === "certificado_medico" &&
                !Number.isNaN(diasReposoNum) &&
                diasReposoNum > 0 && (
                  <p>
                    Se prescribe{" "}
                    <strong>reposo médico por {diasReposoNum} día(s)</strong> a
                    partir del {formatearFechaLarga(fechaEmision)}.
                  </p>
                )}

              {observaciones.trim() && (
                <p className="whitespace-pre-wrap">
                  <strong>Observaciones:</strong> {observaciones}
                </p>
              )}

              {tipoClinico === "certificado_medico" &&
                recomendaciones.trim() && (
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
    </div>
  );
}
