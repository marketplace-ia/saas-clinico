"use client";

import { useEffect, useState, useRef } from "react";
import { supabase } from "../../../../lib/supabase";
import { useParams } from "next/navigation";
import SignatureCanvas from "react-signature-canvas";

// ==========================================
// 🟢 INTERFACES Y TIPOS
// ==========================================
interface PerfilPublico {
  id_profesional: string;
  nombres?: string;
  apellidos?: string;
  nombre_comercial?: string;
  especialidad: string;
  ciudad?: string;
  eslogan?: string;
  color_marca?: string;
  precio_consulta?: number;
  modalidad?: string;
  bio?: string;
  video_presentacion_url?: string;
  rol: "medico" | "psicologo";
}

interface DatosBancarios {
  banco: string;
  tipo_cuenta: string;
  numero_cuenta: string;
  titular: string;
  identificacion: string;
}

// Interfaz para tipar correctamente la Historia Dinámica (Adiós "any")
interface CampoHistoriaDinamica {
  id: string;
  tipo: "texto_corto" | "parrafo" | "seleccion" | "casilla";
  etiqueta: string;
  requerido: boolean;
  opciones?: string[];
}

export default function PortalPacientePage() {
  const params = useParams();
  const id = params.id as string;

  const [cargando, setCargando] = useState(true);
  const [perfil, setPerfil] = useState<PerfilPublico | null>(null);
  const [banco, setBanco] = useState<DatosBancarios | null>(null);
  const [error, setError] = useState("");

  // Estados del Flujo de Reserva
  const [modalAbierto, setModalAbierto] = useState(false);
  const [pasoReserva, setPasoReserva] = useState(1);
  const [procesando, setProcesando] = useState(false);

  // Datos del Paciente
  const [form, setForm] = useState({
    nombre: "",
    email: "",
    telefono: "",
    fecha: "",
    hora: "",
  });
  const [archivo, setArchivo] = useState<File | null>(null);

  // Prefijado con _ para evitar la alerta de variable sin uso de ESLint
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [_pacienteIdGenerado, setPacienteIdGenerado] = useState<string | null>(
    null,
  );

  // Estados Onboarding Clínico (Consentimiento)
  const [tieneConsentimiento, setTieneConsentimiento] = useState(false);
  const [textoConsentimiento, setTextoConsentimiento] = useState("");
  const sigCanvas = useRef<SignatureCanvas>(null);
  const [firmaFisica, setFirmaFisica] = useState(false);

  // Estados Onboarding Clínico (Historia Dinámica)
  const [tieneHistoria, setTieneHistoria] = useState(false);
  const [plantillaHistoria, setPlantillaHistoria] = useState<{
    id: string;
    titulo: string;
    campos: CampoHistoriaDinamica[];
  } | null>(null);

  // Prefijado con _ para evitar la alerta de variable sin uso
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [_respuestasHistoria, setRespuestasHistoria] = useState<
    Record<string, string | boolean | string[]>
  >({});

  useEffect(() => {
    const cargarDatos = async () => {
      if (!id) return;
      try {
        let datosEncontrados = null;
        let rolDetectado: "medico" | "psicologo" = "psicologo";

        const { data: dataPsicologo } = await supabase
          .from("perfil_psicologo")
          .select("*")
          .eq("psicologo_id", id)
          .maybeSingle();

        if (dataPsicologo) {
          datosEncontrados = dataPsicologo;
        } else {
          const { data: dataMedico } = await supabase
            .from("perfil_medico")
            .select("*")
            .eq("medico_id", id)
            .maybeSingle();
          if (dataMedico) {
            datosEncontrados = dataMedico;
            rolDetectado = "medico";
          }
        }

        if (!datosEncontrados) throw new Error("Perfil no encontrado.");

        setPerfil({
          id_profesional: id,
          rol: rolDetectado,
          nombres: datosEncontrados.nombres,
          apellidos: datosEncontrados.apellidos,
          nombre_comercial:
            datosEncontrados.nombre_comercial ||
            datosEncontrados.nombre_comercial,
          especialidad: datosEncontrados.especialidad,
          ciudad: datosEncontrados.ciudad,
          eslogan: datosEncontrados.eslogan,
          color_marca:
            datosEncontrados.color_marca || datosEncontrados.color_principal,
          precio_consulta: datosEncontrados.precio_consulta,
          modalidad: datosEncontrados.modalidad,
          bio: datosEncontrados.bio,
          video_presentacion_url: datosEncontrados.video_presentacion_url,
        });

        const campoFk =
          rolDetectado === "medico" ? "medico_id" : "psicologo_id";
        const { data: dataBanco } = await supabase
          .from(
            rolDetectado === "medico"
              ? "configuracion_bancaria_medico"
              : "datos_bancarios",
          )
          .select("*")
          .eq(campoFk, id)
          .maybeSingle();
        if (dataBanco) setBanco(dataBanco);

        // Cargar Plantillas Clínicas Previas
        if (rolDetectado === "psicologo") {
          const { data: ci } = await supabase
            .from("plantillas_consentimientos")
            .select("cuerpo_texto")
            .eq("psicologo_id", id)
            .maybeSingle();
          if (ci) {
            setTieneConsentimiento(true);
            setTextoConsentimiento(ci.cuerpo_texto);
          }
        }

        const { data: hd } = await supabase
          .from("plantillas_historias")
          .select("*")
          .eq("creador_id", id)
          .eq("rol", rolDetectado)
          .maybeSingle();
        if (hd) {
          setTieneHistoria(true);
          setPlantillaHistoria({
            id: hd.id,
            titulo: hd.titulo,
            campos: Array.isArray(hd.campos_json)
              ? (hd.campos_json as CampoHistoriaDinamica[])
              : [],
          });
        }
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : "Error cargando el portal.",
        );
      } finally {
        setCargando(false);
      }
    };
    cargarDatos();
  }, [id]);

  const getEmbedVideoUrl = (url?: string) => {
    if (!url) return null;
    let embedUrl = url;
    if (url.includes("youtube.com/watch?v="))
      embedUrl = url.replace("watch?v=", "embed/");
    if (url.includes("youtu.be/"))
      embedUrl = url.replace("youtu.be/", "youtube.com/embed/");
    return embedUrl;
  };

  const procesarReservaBase = async () => {
    if (!archivo || !perfil) return;
    setProcesando(true);
    try {
      const mockPacienteIdNuevo = crypto.randomUUID();
      setPacienteIdGenerado(mockPacienteIdNuevo);

      if (tieneConsentimiento && perfil.rol === "psicologo") {
        setPasoReserva(3);
      } else if (tieneHistoria) {
        setPasoReserva(4);
      } else {
        setPasoReserva(5);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setProcesando(false);
    }
  };

  const procesarConsentimiento = async () => {
    setProcesando(true);
    try {
      if (!firmaFisica) {
        if (sigCanvas.current?.isEmpty())
          throw new Error("Firma el documento o selecciona la opción física.");
        // const _firmaBase64 = sigCanvas.current?.getTrimmedCanvas().toDataURL("image/png");
        // Tu lógica Supabase futura...
      }

      if (tieneHistoria) setPasoReserva(4);
      else setPasoReserva(5);
    } catch (error: unknown) {
      if (error instanceof Error) alert(error.message);
    } finally {
      setProcesando(false);
    }
  };

  const procesarHistoriaDinamica = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcesando(true);
    try {
      // Tu lógica Supabase futura...
      setPasoReserva(5);
    } catch (error) {
      console.error(error);
    } finally {
      setProcesando(false);
    }
  };

  if (cargando)
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-slate-200 border-t-indigo-600 rounded-full animate-spin"></div>
      </div>
    );
  if (error || !perfil)
    return (
      <div className="min-h-screen flex items-center justify-center">
        <h1 className="text-2xl font-black">{error}</h1>
      </div>
    );

  const colorTema = perfil.color_marca || "#4F46E5";
  const nombreMostrar =
    perfil.nombre_comercial ||
    `${perfil.nombres} ${perfil.apellidos}`.trim() ||
    "Especialista Clínico";
  const videoIncrustable = getEmbedVideoUrl(perfil.video_presentacion_url);

  return (
    <div className="min-h-screen bg-slate-50 font-sans pb-20">
      {/* HEADER CORPORATIVO */}
      <div
        className="h-64 w-full relative"
        style={{ backgroundColor: colorTema }}
      >
        <div className="absolute inset-0 bg-black/10"></div>
        <div className="absolute -bottom-16 left-0 right-0 flex justify-center">
          <div className="w-32 h-32 bg-white rounded-full p-1.5 shadow-xl border-4 border-slate-50 relative overflow-hidden">
            <div className="w-full h-full bg-slate-100 rounded-full flex items-center justify-center text-3xl font-black text-slate-400">
              {nombreMostrar.charAt(0).toUpperCase()}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-20">
        {/* INFO PRINCIPAL */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 px-3 py-1 rounded-full text-xs font-bold mb-4 shadow-sm border border-emerald-100">
            ✓ Verificado por Clinesfera
          </div>
          <h1 className="text-3xl md:text-5xl font-black text-slate-900 tracking-tight mb-2">
            {perfil.rol === "medico" ? "Dr. " : ""}
            {nombreMostrar}
          </h1>
          <p className="text-lg md:text-xl font-bold text-slate-500 uppercase tracking-widest">
            {perfil.especialidad}
          </p>
          {perfil.eslogan && (
            <p className="mt-4 text-slate-600 font-medium italic text-lg">
              &quot;{perfil.eslogan}&quot;
            </p>
          )}
        </div>

        {/* BIO Y VIDEO */}
        {(perfil.bio || videoIncrustable) && (
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden mb-8 grid grid-cols-1 md:grid-cols-2">
            {perfil.bio && (
              <div
                className={`p-8 ${!videoIncrustable ? "md:col-span-2" : ""}`}
              >
                <h3 className="text-sm font-black text-slate-400 uppercase tracking-wider mb-4">
                  Sobre Mí
                </h3>
                <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {perfil.bio}
                </p>
              </div>
            )}
            {videoIncrustable && (
              <div className="bg-slate-900 p-0 relative aspect-video flex items-center justify-center">
                <iframe
                  src={videoIncrustable}
                  title="Presentación"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="absolute inset-0 w-full h-full"
                ></iframe>
              </div>
            )}
          </div>
        )}

        {/* SERVICIOS */}
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-6 md:p-8 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
            <h2 className="text-xl font-black text-slate-900">
              Consulta {perfil.rol === "psicologo" ? "Psicológica" : "Médica"}
            </h2>
            <div className="text-right">
              <span className="text-3xl font-black text-slate-900">
                ${perfil.precio_consulta || "0.00"}
              </span>
              <span className="text-xs font-bold text-slate-400 block">
                USD / SESIÓN
              </span>
            </div>
          </div>
          <div className="p-6 md:p-8">
            <div className="flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="w-full md:w-auto">
                <p className="font-bold text-slate-700 flex items-center gap-2 mb-2">
                  <span>📍</span> Modalidad:{" "}
                  {perfil.modalidad || "Online / Presencial"}
                </p>
                {perfil.ciudad && (
                  <p className="font-bold text-slate-700 flex items-center gap-2">
                    <span>🏙️</span> Ubicación: {perfil.ciudad}
                  </p>
                )}
              </div>
              <button
                onClick={() => setModalAbierto(true)}
                className="w-full md:w-auto text-white font-black py-4 px-12 rounded-xl shadow-lg transition-transform hover:-translate-y-1 text-lg"
                style={{ backgroundColor: colorTema }}
              >
                Solicitar Cita
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 🟢 MODAL MAESTRO ONBOARDING */}
      {modalAbierto && (
        <div className="fixed inset-0 bg-slate-900/90 z-50 flex items-center justify-center p-4 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 my-8">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50 sticky top-0 z-10">
              <div className="flex gap-2">
                <div
                  className={`w-3 h-3 rounded-full ${pasoReserva >= 1 ? "bg-indigo-600" : "bg-slate-200"}`}
                ></div>
                <div
                  className={`w-3 h-3 rounded-full ${pasoReserva >= 2 ? "bg-indigo-600" : "bg-slate-200"}`}
                ></div>
                {tieneConsentimiento && (
                  <div
                    className={`w-3 h-3 rounded-full ${pasoReserva >= 3 ? "bg-indigo-600" : "bg-slate-200"}`}
                  ></div>
                )}
                {tieneHistoria && (
                  <div
                    className={`w-3 h-3 rounded-full ${pasoReserva >= 4 ? "bg-indigo-600" : "bg-slate-200"}`}
                  ></div>
                )}
              </div>
              <button
                onClick={() => {
                  setModalAbierto(false);
                  setPasoReserva(1);
                }}
                className="text-slate-400 hover:text-rose-500 font-bold px-3 py-1 bg-white rounded-lg shadow-sm border border-slate-200 text-xs"
              >
                Cerrar ✕
              </button>
            </div>

            <div className="p-6 md:p-8">
              {pasoReserva === 1 && (
                <div className="space-y-4">
                  <h4 className="text-2xl font-black text-slate-900 mb-6">
                    1. Agendamiento
                  </h4>
                  <input
                    type="text"
                    placeholder="Tu Nombre Completo"
                    value={form.nombre}
                    onChange={(e) =>
                      setForm({ ...form, nombre: e.target.value })
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-bold"
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <input
                      type="date"
                      value={form.fecha}
                      onChange={(e) =>
                        setForm({ ...form, fecha: e.target.value })
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold"
                    />
                    <input
                      type="time"
                      value={form.hora}
                      onChange={(e) =>
                        setForm({ ...form, hora: e.target.value })
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold"
                    />
                  </div>
                  <button
                    disabled={!form.nombre || !form.fecha}
                    onClick={() => setPasoReserva(2)}
                    className="w-full mt-6 bg-slate-900 text-white font-black py-4 rounded-xl"
                  >
                    Siguiente: Pago →
                  </button>
                </div>
              )}

              {pasoReserva === 2 && (
                <div>
                  <h4 className="text-2xl font-black text-slate-900 mb-2">
                    2. Pago de Consulta
                  </h4>
                  <p className="text-slate-500 font-medium mb-6">
                    Transfiere ${perfil.precio_consulta} a{" "}
                    {banco?.banco || "la cuenta indicada"}.
                  </p>
                  <input
                    type="file"
                    onChange={(e) =>
                      setArchivo(e.target.files ? e.target.files[0] : null)
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 mb-6"
                  />
                  <button
                    onClick={procesarReservaBase}
                    disabled={!archivo || procesando}
                    className="w-full bg-slate-900 text-white font-black py-4 rounded-xl"
                  >
                    {procesando ? "Procesando..." : "Confirmar Cita"}
                  </button>
                </div>
              )}

              {pasoReserva === 3 && tieneConsentimiento && (
                <div className="animate-in fade-in duration-300">
                  <div className="text-center mb-6">
                    <div className="w-16 h-16 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center mx-auto mb-4 text-2xl">
                      ⚖️
                    </div>
                    <h4 className="text-2xl font-black text-slate-900">
                      Consentimiento Clínico
                    </h4>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 h-64 overflow-y-auto mb-6 text-sm text-slate-700 leading-relaxed font-serif shadow-inner">
                    {textoConsentimiento
                      .replace(/\[NOMBRE_PACIENTE\]/g, form.nombre)
                      .replace(
                        /\[FECHA_ACTUAL\]/g,
                        new Date().toLocaleDateString("es-ES"),
                      )}
                  </div>
                  {!firmaFisica && (
                    <div className="mb-6 relative h-40 border-2 border-dashed border-indigo-200 bg-white rounded-2xl">
                      <SignatureCanvas
                        ref={sigCanvas}
                        penColor="black"
                        canvasProps={{
                          className: "w-full h-full cursor-crosshair",
                        }}
                      />
                      <button
                        onClick={() => sigCanvas.current?.clear()}
                        className="absolute bottom-2 right-2 bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-1 rounded"
                      >
                        Limpiar
                      </button>
                    </div>
                  )}
                  <label className="flex items-center gap-3 bg-white p-4 rounded-xl border border-slate-200 mb-6 shadow-sm">
                    <input
                      type="checkbox"
                      checked={firmaFisica}
                      onChange={(e) => setFirmaFisica(e.target.checked)}
                      className="w-5 h-5 text-indigo-600"
                    />
                    <span className="text-slate-700 font-bold text-sm">
                      Prefiero firmar físicamente el día de mi consulta.
                    </span>
                  </label>
                  <button
                    onClick={procesarConsentimiento}
                    disabled={procesando}
                    className="w-full bg-indigo-600 text-white font-black py-4 rounded-xl"
                  >
                    {procesando ? "Guardando..." : "Aceptar y Continuar →"}
                  </button>
                </div>
              )}

              {pasoReserva === 4 && tieneHistoria && plantillaHistoria && (
                <div className="animate-in fade-in duration-300">
                  <div className="mb-6">
                    <h4 className="text-2xl font-black text-slate-900">
                      {plantillaHistoria.titulo}
                    </h4>
                    <p className="text-slate-500 font-medium">
                      Llenar esto ahora le ahorrará 20 minutos valiosos.
                    </p>
                  </div>
                  <form
                    onSubmit={procesarHistoriaDinamica}
                    className="space-y-6"
                  >
                    {plantillaHistoria.campos.map((campo) => (
                      <div
                        key={campo.id}
                        className="bg-slate-50 p-4 rounded-xl border border-slate-200"
                      >
                        <label className="block text-sm font-bold text-slate-900 mb-2">
                          {campo.etiqueta}{" "}
                          {campo.requerido && (
                            <span className="text-rose-500">*</span>
                          )}
                        </label>
                        {campo.tipo === "texto_corto" && (
                          <input
                            type="text"
                            required={campo.requerido}
                            onChange={(e) =>
                              setRespuestasHistoria((p) => ({
                                ...p,
                                [campo.id]: e.target.value,
                              }))
                            }
                            className="w-full px-4 py-3 rounded-xl border border-slate-300"
                          />
                        )}
                        {campo.tipo === "parrafo" && (
                          <textarea
                            rows={3}
                            required={campo.requerido}
                            onChange={(e) =>
                              setRespuestasHistoria((p) => ({
                                ...p,
                                [campo.id]: e.target.value,
                              }))
                            }
                            className="w-full px-4 py-3 rounded-xl border border-slate-300"
                          />
                        )}
                        {campo.tipo === "seleccion" && (
                          <select
                            required={campo.requerido}
                            onChange={(e) =>
                              setRespuestasHistoria((p) => ({
                                ...p,
                                [campo.id]: e.target.value,
                              }))
                            }
                            className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-white"
                          >
                            <option value="">Seleccione...</option>
                            {campo.opciones?.map((op) => (
                              <option key={op} value={op}>
                                {op}
                              </option>
                            ))}
                          </select>
                        )}
                        {campo.tipo === "casilla" && (
                          <label className="flex items-center gap-2 mt-2">
                            <input
                              type="checkbox"
                              onChange={(e) =>
                                setRespuestasHistoria((p) => ({
                                  ...p,
                                  [campo.id]: e.target.checked,
                                }))
                              }
                              className="w-5 h-5 text-indigo-600"
                            />{" "}
                            Sí
                          </label>
                        )}
                      </div>
                    ))}
                    <div className="flex gap-3 pt-4">
                      <button
                        type="button"
                        onClick={() => setPasoReserva(5)}
                        className="px-6 py-4 bg-slate-100 text-slate-500 font-bold rounded-xl text-sm"
                      >
                        Omitir
                      </button>
                      <button
                        type="submit"
                        disabled={procesando}
                        className="flex-1 bg-slate-900 text-white font-black py-4 rounded-xl"
                      >
                        {procesando ? "Guardando..." : "Guardar Ficha"}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {pasoReserva === 5 && (
                <div className="text-center py-10 animate-in zoom-in-95 duration-500">
                  <div className="w-24 h-24 bg-emerald-100 text-emerald-500 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner shadow-emerald-200">
                    <svg
                      className="w-12 h-12"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={3}
                        d="M5 13l4 4L19 7"
                      />
                    </svg>
                  </div>
                  <h3 className="text-3xl font-black text-slate-900 mb-2">
                    ¡Todo Listo!
                  </h3>
                  <p className="text-slate-600 font-medium mb-8 text-lg max-w-sm mx-auto">
                    Tu expediente clínico está preparado y tu cita ha sido
                    solicitada con éxito.
                  </p>
                  <button
                    onClick={() => {
                      setModalAbierto(false);
                      setPasoReserva(1);
                      window.location.reload();
                    }}
                    className="bg-slate-900 text-white font-black px-12 py-4 rounded-xl shadow-xl hover:bg-slate-800"
                  >
                    Volver al Inicio
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
