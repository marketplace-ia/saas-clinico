"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { supabase } from "../../../../lib/supabase";
import SelectorCIE10 from "../../../components/SelectorCIE10";

interface PacienteResumen {
  id: string;
  nombres?: string | null;
  apellidos?: string | null;
  nombre_completo?: string | null;
  identificacion?: string | null;
  fecha_nacimiento?: string | null;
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

interface MedicamentoItem {
  id: string;
  nombre: string;
  cantidad: string;
  posologia: string;
  duracion: string;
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

function calcularEdad(fechaNac?: string | null): string {
  if (!fechaNac) return "";
  const nacimiento = new Date(`${fechaNac}T12:00:00`);
  if (Number.isNaN(nacimiento.getTime())) return "";
  const hoy = new Date();
  let edad = hoy.getFullYear() - nacimiento.getFullYear();
  const mes = hoy.getMonth() - nacimiento.getMonth();
  if (mes < 0 || (mes === 0 && hoy.getDate() < nacimiento.getDate())) {
    edad -= 1;
  }
  return edad >= 0 ? `${edad} años` : "";
}

function generarCodigoReceta(): string {
  const ahora = new Date();
  const ymd = `${ahora.getFullYear()}${String(ahora.getMonth() + 1).padStart(2, "0")}${String(ahora.getDate()).padStart(2, "0")}`;
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `RX-${ymd}-${random}`;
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

export default function RecetasMedicasPage() {
  const [cargando, setCargando] = useState(true);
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

  // Datos de la receta
  const [pacienteId, setPacienteId] = useState("");
  const [pacienteNombre, setPacienteNombre] = useState("");
  const [pacienteIdentificacion, setPacienteIdentificacion] = useState("");
  const [pacienteEdad, setPacienteEdad] = useState("");
  const [alergias, setAlergias] = useState("No refiere");
  const [fechaEmision, setFechaEmision] = useState(obtenerFechaHoyLocal);
  const [diagnosticoCie10, setDiagnosticoCie10] = useState("");
  const [indicacionesGenerales, setIndicacionesGenerales] = useState("");
  const [codigoReceta, setCodigoReceta] = useState(generarCodigoReceta);
  const [copiado, setCopiado] = useState(false);

  const [medicamentos, setMedicamentos] = useState<MedicamentoItem[]>([
    {
      id: "med_1",
      nombre: "",
      cantidad: "",
      posologia: "",
      duracion: "",
    },
  ]);

  useEffect(() => {
    let activo = true;

    const cargarDatos = async () => {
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
            .select(
              "id, nombres, apellidos, nombre_completo, identificacion, fecha_nacimiento",
            )
            .eq("tenant_id", resTu.data.tenant_id)
            .order("apellidos", { ascending: true });
          if (activo && dataPac) setPacientes(dataPac as PacienteResumen[]);
        } else {
          const { data: dataPac } = await supabase
            .from("pacientes")
            .select(
              "id, nombres, apellidos, nombre_completo, identificacion, fecha_nacimiento",
            )
            .eq("medico_id", uid)
            .order("apellidos", { ascending: true });
          if (activo && dataPac) setPacientes(dataPac as PacienteResumen[]);
        }
      } catch (error) {
        console.error("Error cargando datos de recetas médicas:", error);
      } finally {
        if (activo) setCargando(false);
      }
    };

    void cargarDatos();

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
    setPacienteEdad(calcularEdad(encontrado.fecha_nacimiento));
  };

  const agregarMedicamento = () => {
    setMedicamentos((prev) => [
      ...prev,
      {
        id: `med_${Date.now()}_${prev.length + 1}`,
        nombre: "",
        cantidad: "",
        posologia: "",
        duracion: "",
      },
    ]);
  };

  const actualizarMedicamento = (
    id: string,
    campo: keyof Omit<MedicamentoItem, "id">,
    valor: string,
  ) => {
    setMedicamentos((prev) =>
      prev.map((m) => (m.id === id ? { ...m, [campo]: valor } : m)),
    );
  };

  const eliminarMedicamento = (id: string) => {
    setMedicamentos((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((m) => m.id !== id);
    });
  };

  const limpiarFormulario = () => {
    setPacienteId("");
    setPacienteNombre("");
    setPacienteIdentificacion("");
    setPacienteEdad("");
    setAlergias("No refiere");
    setDiagnosticoCie10("");
    setIndicacionesGenerales("");
    setMedicamentos([
      {
        id: `med_${Date.now()}`,
        nombre: "",
        cantidad: "",
        posologia: "",
        duracion: "",
      },
    ]);
    setCodigoReceta(generarCodigoReceta());
  };

  const medicamentosValidos = medicamentos.filter(
    (m) => m.nombre.trim().length > 0,
  );

  const copiarResumenTexto = async () => {
    if (!pacienteNombre.trim() || medicamentosValidos.length === 0) {
      alert("Completa el paciente y al menos un medicamento antes de copiar.");
      return;
    }

    const lineasMeds = medicamentosValidos
      .map(
        (m, i) =>
          `${i + 1}. ${m.nombre.trim()}${m.cantidad.trim() ? ` (${m.cantidad.trim()})` : ""}\n   Indicaciones: ${m.posologia.trim() || "Según indicación médica"}${m.duracion.trim() ? ` — Duración: ${m.duracion.trim()}` : ""}`,
      )
      .join("\n");

    const resumen = [
      `RECETA MÉDICA — ${emisor.nombre_comercial}`,
      `${emisor.nombre_completo} (${emisor.especialidad})`,
      `Fecha: ${formatearFechaLarga(fechaEmision)}`,
      `Paciente: ${pacienteNombre.trim()}${pacienteIdentificacion.trim() ? ` | ID: ${pacienteIdentificacion.trim()}` : ""}`,
      diagnosticoCie10.trim()
        ? `Diagnóstico (CIE-10): ${diagnosticoCie10.trim()}`
        : "",
      "",
      "Rp.:",
      lineasMeds,
      indicacionesGenerales.trim()
        ? `\nIndicaciones generales / signos de alarma:\n${indicacionesGenerales.trim()}`
        : "",
    ]
      .filter((l) => l !== "")
      .join("\n");

    try {
      await navigator.clipboard.writeText(resumen);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2200);
    } catch {
      alert("No se pudo copiar al portapapeles.");
    }
  };

  const imprimirRecetaPdf = (e: React.FormEvent) => {
    e.preventDefault();

    if (!pacienteNombre.trim()) {
      alert("Ingresa o selecciona el nombre del paciente.");
      return;
    }

    if (medicamentosValidos.length === 0) {
      alert("Agrega al menos un medicamento con su nombre y concentración.");
      return;
    }

    const codigo = generarCodigoReceta();
    setCodigoReceta(codigo);

    const accentColor = emisor.color_marca || "#0d9488";
    const fechaLarga = formatearFechaLarga(fechaEmision);
    const credenciales = [
      emisor.registro_senescyt
        ? `Reg. SENESCYT: ${escaparHtml(emisor.registro_senescyt)}`
        : "",
      emisor.codigo_msp ? `Código MSP: ${escaparHtml(emisor.codigo_msp)}` : "",
    ]
      .filter(Boolean)
      .join(" &nbsp;|&nbsp; ");

    const filasMedsHtml = medicamentosValidos
      .map(
        (m, i) => `
        <tr>
          <td style="width:28px; font-weight:800; color:${accentColor};">${i + 1}.</td>
          <td>
            <div style="font-weight:800; color:#0f172a;">${escaparHtml(m.nombre.trim())}</div>
            ${m.posologia.trim() ? `<div style="color:#334155; margin-top:4px;">${escaparHtml(m.posologia.trim())}</div>` : ""}
          </td>
          <td style="width:110px; text-align:center; font-weight:700; color:#334155;">${escaparHtml(m.cantidad.trim() || "—")}</td>
          <td style="width:125px; text-align:right; font-weight:700; color:#475569;">${escaparHtml(m.duracion.trim() || "Según indicación")}</td>
        </tr>
      `,
      )
      .join("");

    const html = `
      <!DOCTYPE html>
      <html lang="es">
        <head>
          <meta charset="utf-8" />
          <title>Receta Médica - ${escaparHtml(pacienteNombre.trim())}</title>
          <style>
            @page { margin: 26px; }
            body { font-family: Helvetica, Arial, sans-serif; color: #0f172a; font-size: 13px; line-height: 1.55; padding: 18px; max-width: 800px; margin: 0 auto; }
            .header { border-bottom: 3px solid ${accentColor}; padding-bottom: 14px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
            .brand { font-size: 20px; font-weight: 800; color: ${accentColor}; margin: 0; }
            .prof-meta { font-size: 12px; color: #334155; margin-top: 4px; }
            .doc-code { text-align: right; font-size: 11px; color: #64748b; white-space: nowrap; }
            .doc-title { text-align: center; font-size: 16px; font-weight: 800; letter-spacing: 0.9px; color: #0f172a; background: #f8fafc; border: 1px solid #e2e8f0; padding: 9px 14px; border-radius: 8px; margin-bottom: 18px; }
            .patient-box { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px; font-size: 12.5px; }
            .dx-box { background: #f8fafc; border-left: 4px solid ${accentColor}; padding: 10px 14px; border-radius: 6px; margin-bottom: 18px; font-size: 12.5px; }
            .rp-heading { color: ${accentColor}; font-size: 14px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; margin: 0 0 8px 0; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
            th { text-align: left; font-size: 10.5px; text-transform: uppercase; color: #64748b; border-bottom: 2px solid #cbd5e1; padding: 8px 6px; }
            td { padding: 10px 6px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
            .indications { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; margin-bottom: 18px; }
            .signature-block { margin-top: 56px; text-align: center; }
            .sig-line { width: 250px; border-top: 1.5px solid #334155; margin: 0 auto 8px auto; }
            .sig-name { font-weight: 800; font-size: 14px; color: #0f172a; }
            .sig-sub { font-size: 11.5px; color: #475569; }
            .footer { margin-top: 36px; padding-top: 10px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #94a3b8; text-align: center; }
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
              <strong>Fecha:</strong> ${escaparHtml(fechaLarga)}<br/>
              <strong>Receta N.º:</strong> ${escaparHtml(codigo)}
            </div>
          </div>

          <div class="doc-title">RECETA MÉDICA (Rp.)</div>

          <div class="patient-box">
            <div><strong>Paciente:</strong> ${escaparHtml(pacienteNombre.trim())}</div>
            <div><strong>Cédula / ID:</strong> ${escaparHtml(pacienteIdentificacion.trim() || "No registrada")}</div>
            <div><strong>Edad:</strong> ${escaparHtml(pacienteEdad.trim() || "No registrada")}</div>
            <div><strong>Alergias:</strong> ${escaparHtml(alergias.trim() || "No refiere")}</div>
          </div>

          ${diagnosticoCie10.trim() ? `<div class="dx-box"><strong>Diagnóstico (CIE-10):</strong> ${escaparHtml(diagnosticoCie10.trim())}</div>` : ""}

          <h2 class="rp-heading">Rp. / Prescripción Farmacológica</h2>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Medicamento e Indicaciones de Uso</th>
                <th style="text-align:center;">Cantidad</th>
                <th style="text-align:right;">Duración</th>
              </tr>
            </thead>
            <tbody>
              ${filasMedsHtml}
            </tbody>
          </table>

          ${indicacionesGenerales.trim() ? `<div class="indications"><strong>Indicaciones Generales y Signos de Alarma:</strong><br/>${escaparHtml(indicacionesGenerales.trim())}</div>` : ""}

          <div class="signature-block">
            <div class="sig-line"></div>
            <div class="sig-name">${escaparHtml(emisor.nombre_completo)}</div>
            <div class="sig-sub">${escaparHtml(emisor.especialidad)}</div>
            ${credenciales ? `<div class="sig-sub">${credenciales}</div>` : ""}
          </div>

          <div class="footer">
            Receta emitida digitalmente a través de Clinesfera • Código: ${escaparHtml(codigo)}
          </div>
          <script>
            window.onload = function() { window.print(); };
          </script>
        </body>
      </html>
    `;

    const win = window.open("", "_blank", "width=920,height=740");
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
            Recetas Médicas (Rp.)
          </h1>
          <p className="text-slate-500 font-medium text-base md:text-lg">
            Genera prescripciones farmacológicas con diagnóstico oficial CIE-10,
            posología detallada e impresión inmediata en PDF.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={copiarResumenTexto}
            className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-sm transition-colors"
          >
            {copiado ? "✓ Copiado" : "Copiar texto"}
          </button>
          <button
            type="button"
            onClick={limpiarFormulario}
            className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-600 font-bold text-sm transition-colors"
          >
            Nueva Receta
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* FORMULARIO DE PRESCRIPCIÓN */}
        <form
          onSubmit={imprimirRecetaPdf}
          className="lg:col-span-7 bg-white rounded-3xl p-6 md:p-7 border border-slate-200 shadow-sm space-y-5"
        >
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Paciente Registrado (Opcional)
            </label>
            <select
              value={pacienteId}
              onChange={(e) => manejarSeleccionPaciente(e.target.value)}
              disabled={cargando}
              className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-800 font-bold text-sm"
            >
              <option value="">
                {cargando
                  ? "Cargando pacientes..."
                  : "-- Seleccionar del directorio o ingresar manualmente --"}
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Edad
              </label>
              <input
                type="text"
                value={pacienteEdad}
                onChange={(e) => setPacienteEdad(e.target.value)}
                placeholder="Ej. 32 años"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-800 font-medium text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Alergias Conocidas
              </label>
              <input
                type="text"
                value={alergias}
                onChange={(e) => setAlergias(e.target.value)}
                placeholder="No refiere / Penicilina..."
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-800 font-medium text-sm"
              />
            </div>
          </div>

          <SelectorCIE10
            label="Diagnóstico (CIE-10)"
            value={diagnosticoCie10}
            onChange={setDiagnosticoCie10}
            rol="medico"
            placeholder="Ej. J03.9 - Amigdalitis aguda, no especificada"
            helperText="Catálogo oficial CIE-10 sincronizado con la app móvil."
          />

          {/* LISTA DINÁMICA DE MEDICAMENTOS */}
          <div className="pt-2">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                Prescripción (Rp.)
              </h2>
              <button
                type="button"
                onClick={agregarMedicamento}
                className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors"
              >
                + Agregar Medicamento
              </button>
            </div>

            <div className="space-y-4">
              {medicamentos.map((med, idx) => (
                <div
                  key={med.id}
                  className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-teal-700 uppercase">
                      Medicamento #{idx + 1}
                    </span>
                    {medicamentos.length > 1 && (
                      <button
                        type="button"
                        onClick={() => eliminarMedicamento(med.id)}
                        className="text-xs font-bold text-rose-600 hover:underline"
                      >
                        Eliminar
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={med.nombre}
                    onChange={(e) =>
                      actualizarMedicamento(med.id, "nombre", e.target.value)
                    }
                    placeholder="Nombre genérico / concentración (ej. Paracetamol 500 mg tabletas)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-teal-500 outline-none text-sm font-semibold text-slate-800"
                  />

                  <input
                    type="text"
                    value={med.posologia}
                    onChange={(e) =>
                      actualizarMedicamento(med.id, "posologia", e.target.value)
                    }
                    placeholder="Posología y vía (ej. Tomar 1 tableta vía oral cada 8 horas después de comidas)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-teal-500 outline-none text-sm text-slate-700"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={med.cantidad}
                      onChange={(e) =>
                        actualizarMedicamento(
                          med.id,
                          "cantidad",
                          e.target.value,
                        )
                      }
                      placeholder="Cantidad (ej. #15 tabletas / 1 frasco)"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-teal-500 outline-none text-sm text-slate-700"
                    />
                    <input
                      type="text"
                      value={med.duracion}
                      onChange={(e) =>
                        actualizarMedicamento(
                          med.id,
                          "duracion",
                          e.target.value,
                        )
                      }
                      placeholder="Duración (ej. Por 5 días)"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-teal-500 outline-none text-sm text-slate-700"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Indicaciones Generales y Signos de Alarma
            </label>
            <textarea
              rows={3}
              value={indicacionesGenerales}
              onChange={(e) => setIndicacionesGenerales(e.target.value)}
              placeholder="Hidratación abundante, control en 72 horas, acudir a urgencias en caso de fiebre persistente o dificultad respiratoria..."
              className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 outline-none text-slate-800 text-sm resize-none"
            />
          </div>

          <button
            type="submit"
            className="w-full bg-teal-600 hover:bg-teal-700 text-white font-black py-4 rounded-xl shadow-md transition-all"
          >
            Imprimir / Guardar Receta PDF
          </button>
        </form>

        {/* VISTA PREVIA EN VIVO DE LA RECETA */}
        <div className="lg:col-span-5">
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm sticky top-6">
            <div className="flex items-start justify-between border-b-2 border-teal-600 pb-4 mb-4 gap-3">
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
              <div className="text-right text-[11px] text-slate-500 shrink-0">
                <p className="font-bold">{fechaEmision}</p>
                <p>{codigoReceta}</p>
              </div>
            </div>

            <div className="text-center text-xs font-black tracking-wider text-slate-800 bg-slate-50 border border-slate-200 rounded-lg py-2 mb-4 uppercase">
              Receta Médica (Rp.)
            </div>

            <div className="grid grid-cols-2 gap-2 bg-slate-50 border border-slate-100 rounded-xl p-3 text-[11.5px] text-slate-700 mb-4">
              <div>
                <span className="font-bold text-slate-900">Paciente:</span>{" "}
                {pacienteNombre.trim() || "—"}
              </div>
              <div>
                <span className="font-bold text-slate-900">ID:</span>{" "}
                {pacienteIdentificacion.trim() || "—"}
              </div>
              <div>
                <span className="font-bold text-slate-900">Edad:</span>{" "}
                {pacienteEdad.trim() || "—"}
              </div>
              <div>
                <span className="font-bold text-slate-900">Alergias:</span>{" "}
                {alergias.trim() || "No refiere"}
              </div>
            </div>

            {diagnosticoCie10.trim() && (
              <div className="bg-teal-50/70 border-l-4 border-teal-600 p-2.5 rounded-r-lg text-xs mb-4">
                <span className="font-bold text-slate-900">
                  Diagnóstico (CIE-10):
                </span>{" "}
                <span className="font-semibold text-teal-900">
                  {diagnosticoCie10}
                </span>
              </div>
            )}

            <div className="space-y-2.5 mb-4">
              <p className="text-[11px] font-black text-teal-700 uppercase tracking-wider">
                Rp. / Prescripción
              </p>
              {medicamentosValidos.length === 0 ? (
                <p className="text-xs italic text-slate-400 py-3 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  Agrega medicamentos en el formulario para ver la receta aquí.
                </p>
              ) : (
                medicamentosValidos.map((m, idx) => (
                  <div
                    key={m.id}
                    className="border-b border-slate-100 pb-2.5 last:border-b-0 text-xs"
                  >
                    <div className="flex justify-between gap-2">
                      <p className="font-bold text-slate-900">
                        {idx + 1}. {m.nombre.trim()}
                      </p>
                      {m.cantidad.trim() && (
                        <span className="text-[11px] font-bold text-teal-700 shrink-0">
                          {m.cantidad.trim()}
                        </span>
                      )}
                    </div>
                    {m.posologia.trim() && (
                      <p className="text-slate-600 mt-0.5">
                        {m.posologia.trim()}
                      </p>
                    )}
                    {m.duracion.trim() && (
                      <p className="text-[11px] text-slate-400 font-semibold mt-0.5">
                        Duración: {m.duracion.trim()}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>

            {indicacionesGenerales.trim() && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700 mb-4 whitespace-pre-wrap">
                <p className="font-bold text-slate-900 mb-1">
                  Indicaciones Generales:
                </p>
                {indicacionesGenerales}
              </div>
            )}

            <div className="mt-8 pt-4 text-center">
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
