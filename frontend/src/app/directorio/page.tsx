"use client";

import { useEffect, useState, useMemo } from "react";
import { supabase } from "../../../lib/supabase";
import Link from "next/link";

interface Profesional {
  id: string;
  nombre_completo: string;
  especialidad: string;
  ciudad: string;
  modalidad: string;
  precio_consulta: number;
  color_marca: string;
  rol: "medico" | "psicologo";
  bio?: string;
}

type PresupuestoOpcion = "bajo" | "medio" | "alto";

export default function DirectorioPage() {
  const [profesionales, setProfesionales] = useState<Profesional[]>([]);
  const [cargando, setCargando] = useState(true);

  // Filtros
  const [busqueda, setBusqueda] = useState("");
  const [filtroRol, setFiltroRol] = useState<"todos" | "psicologo" | "medico">(
    "todos",
  );
  const [filtroEspecialidad, setFiltroEspecialidad] = useState("Todas");
  const [filtroCiudad, setFiltroCiudad] = useState("Todas");

  // Estados del SmartMatch
  const [modalSmartMatch, setModalSmartMatch] = useState(false);
  const [pasoMatch, setPasoMatch] = useState(1);
  const [matchRespuestas, setMatchRespuestas] = useState({
    paraQuien: "",
    sintoma: "",
    presupuesto: "",
  });
  const [matchResultados, setMatchResultados] = useState<Profesional[]>([]);

  useEffect(() => {
    const cargarDirectorio = async () => {
      try {
        const [resPsicos, resMedicos] = await Promise.all([
          supabase
            .from("perfil_psicologo")
            .select(
              "psicologo_id, nombres, apellidos, nombre_comercial, especialidad, ciudad, modalidad, precio_consulta, color_marca, bio",
            )
            .eq("estado_verificacion", "aprobado"),
          supabase
            .from("perfil_medico")
            .select(
              "medico_id, nombres, apellidos, nombre_comercial, especialidad, ciudad, modalidad, precio_consulta, color_marca, bio",
            )
            .eq("estado_verificacion", "aprobado"),
        ]);

        if (resPsicos.error) {
          console.error("Error cargando psicólogos:", resPsicos.error.message);
        }
        if (resMedicos.error) {
          console.error("Error cargando médicos:", resMedicos.error.message);
        }

        const listaCombinada: Profesional[] = [];

        if (resPsicos.data) {
          resPsicos.data.forEach((p) => {
            const nombreCompleto =
              p.nombre_comercial?.trim() ||
              `${p.nombres || ""} ${p.apellidos || ""}`.trim() ||
              "Psicólogo";

            listaCombinada.push({
              id: p.psicologo_id,
              nombre_completo: nombreCompleto,
              especialidad: p.especialidad || "Psicología",
              ciudad: p.ciudad || "No especificada",
              modalidad: p.modalidad || "Ambas",
              precio_consulta: Number(p.precio_consulta) || 0,
              color_marca: p.color_marca || "#4F46E5",
              rol: "psicologo",
              bio: p.bio || undefined,
            });
          });
        }

        if (resMedicos.data) {
          resMedicos.data.forEach((m) => {
            const nombrePersonal =
              `${m.nombres || ""} ${m.apellidos || ""}`.trim();
            let nombreFinal = m.nombre_comercial?.trim() || nombrePersonal;

            if (!nombreFinal) {
              nombreFinal = "Médico Especialista";
            } else if (
              !m.nombre_comercial?.trim() &&
              !nombreFinal.toLowerCase().startsWith("dr.") &&
              !nombreFinal.toLowerCase().startsWith("dra.")
            ) {
              nombreFinal = `Dr. ${nombreFinal}`;
            }

            listaCombinada.push({
              id: m.medico_id,
              nombre_completo: nombreFinal,
              especialidad: m.especialidad || "Medicina General",
              ciudad: m.ciudad || "No especificada",
              modalidad: m.modalidad || "Ambas",
              precio_consulta: Number(m.precio_consulta) || 0,
              color_marca: m.color_marca || "#0D9488",
              rol: "medico",
              bio: m.bio || undefined,
            });
          });
        }

        setProfesionales(listaCombinada);
      } catch (error) {
        console.error("Error cargando directorio:", error);
      } finally {
        setCargando(false);
      }
    };
    cargarDirectorio();
  }, []);

  // Opciones únicas derivadas con useMemo
  const especialidades = useMemo(
    () =>
      Array.from(
        new Set(profesionales.map((p) => p.especialidad).filter(Boolean)),
      ).sort(),
    [profesionales],
  );

  const ciudades = useMemo(
    () =>
      Array.from(
        new Set(profesionales.map((p) => p.ciudad).filter(Boolean)),
      ).sort(),
    [profesionales],
  );

  // Filtrado en tiempo real
  const filtrados = useMemo(() => {
    let resultado = profesionales;

    if (filtroRol !== "todos") {
      resultado = resultado.filter((p) => p.rol === filtroRol);
    }

    if (busqueda.trim()) {
      const q = busqueda.trim().toLowerCase();
      resultado = resultado.filter(
        (p) =>
          p.nombre_completo.toLowerCase().includes(q) ||
          p.especialidad.toLowerCase().includes(q) ||
          p.ciudad.toLowerCase().includes(q),
      );
    }

    if (filtroEspecialidad !== "Todas") {
      resultado = resultado.filter(
        (p) => p.especialidad === filtroEspecialidad,
      );
    }

    if (filtroCiudad !== "Todas") {
      resultado = resultado.filter((p) => p.ciudad === filtroCiudad);
    }

    return resultado;
  }, [busqueda, filtroRol, filtroEspecialidad, filtroCiudad, profesionales]);

  // Asistente SmartMatch
  const ejecutarSmartMatch = (presupuestoSeleccionado: PresupuestoOpcion) => {
    setMatchRespuestas((prev) => ({
      ...prev,
      presupuesto: presupuestoSeleccionado,
    }));

    let posibles = [...profesionales];

    // Priorizar rol según motivo principal
    if (
      matchRespuestas.sintoma === "Problemas Físicos" ||
      matchRespuestas.sintoma === "Dudas Médicas"
    ) {
      const soloMedicos = posibles.filter((p) => p.rol === "medico");
      if (soloMedicos.length > 0) posibles = soloMedicos;
    } else if (
      [
        "Ansiedad o Estrés",
        "Tristeza / Depresión",
        "Problemas de Pareja",
        "Duelo",
      ].includes(matchRespuestas.sintoma)
    ) {
      const soloPsicos = posibles.filter((p) => p.rol === "psicologo");
      if (soloPsicos.length > 0) posibles = soloPsicos;
    }

    // Filtrar por presupuesto
    let porPresupuesto = posibles;
    if (presupuestoSeleccionado === "bajo") {
      porPresupuesto = posibles.filter((p) => p.precio_consulta <= 30);
    } else if (presupuestoSeleccionado === "medio") {
      porPresupuesto = posibles.filter(
        (p) => p.precio_consulta > 30 && p.precio_consulta <= 60,
      );
    } else if (presupuestoSeleccionado === "alto") {
      porPresupuesto = posibles.filter((p) => p.precio_consulta > 60);
    }

    const candidatos = porPresupuesto.length > 0 ? porPresupuesto : posibles;

    const top3 = [...candidatos].sort(() => 0.5 - Math.random()).slice(0, 3);

    setMatchResultados(top3);
    setPasoMatch(4);
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans pb-20">
      {/* HEADER BUSCADOR */}
      <div className="bg-slate-900 text-white pt-8 pb-20 md:pb-24 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-indigo-500/20 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-teal-500/20 rounded-full blur-3xl -ml-20 -mb-20 pointer-events-none"></div>

        <div className="max-w-7xl mx-auto px-6 relative z-10">
          {/* BARRA SUPERIOR DE NAVEGACIÓN */}
          <div className="flex items-center justify-between mb-12">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-sm font-bold text-slate-300 hover:text-white transition-colors"
            >
              ← Volver a Clinesfera
            </Link>
            <Link
              href="/login"
              className="text-sm font-bold bg-white/10 hover:bg-white/20 text-white px-5 py-2 rounded-full transition-colors"
            >
              Iniciar Sesión
            </Link>
          </div>

          <div className="text-center">
            <h1 className="text-4xl md:text-6xl font-black mb-6 font-serif tracking-tight">
              Encuentra a tu especialista ideal
            </h1>
            <p className="text-lg md:text-xl text-slate-300 mb-10 max-w-2xl mx-auto">
              Conecta con los mejores médicos y psicólogos verificados de
              Latinoamérica. Agenda tu cita en segundos.
            </p>

            <div className="max-w-3xl mx-auto bg-white p-2 rounded-2xl md:rounded-full shadow-2xl flex flex-col md:flex-row gap-2">
              <input
                type="text"
                placeholder="🔍 Buscar por nombre, especialidad o ciudad..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="flex-1 px-6 py-4 bg-transparent outline-none text-slate-900 font-bold placeholder:text-slate-400"
              />
              <div className="w-full md:w-px h-px md:h-8 bg-slate-200 my-auto"></div>
              <select
                value={filtroCiudad}
                onChange={(e) => setFiltroCiudad(e.target.value)}
                className="px-6 py-4 bg-transparent outline-none text-slate-700 font-bold cursor-pointer"
              >
                <option value="Todas">📍 Todas las ciudades</option>
                {ciudades.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <div className="w-full md:w-px h-px md:h-8 bg-slate-200 my-auto"></div>
              <select
                value={filtroEspecialidad}
                onChange={(e) => setFiltroEspecialidad(e.target.value)}
                className="px-6 py-4 bg-transparent outline-none text-slate-700 font-bold cursor-pointer"
              >
                <option value="Todas">⚕️ Especialidad</option>
                {especialidades.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* BANNER SMARTMATCH */}
      <div className="max-w-7xl mx-auto px-6 -mt-8 relative z-20">
        <div className="bg-linear-to-r from-indigo-600 to-purple-600 rounded-3xl p-8 md:p-10 shadow-xl text-white flex flex-col md:flex-row items-center justify-between gap-6">
          <div>
            <span className="bg-white/20 text-white text-xs font-black uppercase tracking-widest px-3 py-1 rounded-full mb-3 inline-block">
              ✨ Asistente Clínico
            </span>
            <h2 className="text-2xl md:text-3xl font-black mb-2">
              ¿No sabes a quién elegir?
            </h2>
            <p className="text-indigo-100 font-medium max-w-lg">
              Responde 3 preguntas rápidas y nuestro algoritmo SmartMatch te
              conectará con los 3 mejores especialistas para tu caso.
            </p>
          </div>
          <button
            onClick={() => {
              setMatchRespuestas({
                paraQuien: "",
                sintoma: "",
                presupuesto: "",
              });
              setModalSmartMatch(true);
              setPasoMatch(1);
            }}
            className="bg-white text-indigo-700 font-black px-8 py-4 rounded-xl shadow-lg hover:scale-105 transition-transform whitespace-nowrap"
          >
            Iniciar SmartMatch →
          </button>
        </div>
      </div>

      {/* FILTRO RÁPIDO DE PROFESIÓN Y GRID */}
      <div className="max-w-7xl mx-auto px-6 pt-12 pb-16">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div className="inline-flex bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm">
            {[
              { id: "todos", label: "Todos" },
              { id: "psicologo", label: "🧠 Psicólogos" },
              { id: "medico", label: "⚕️ Médicos" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() =>
                  setFiltroRol(tab.id as "todos" | "psicologo" | "medico")
                }
                className={`px-5 py-2 rounded-xl text-sm font-bold transition-all ${
                  filtroRol === tab.id
                    ? "bg-slate-900 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {!cargando && (
            <p className="text-sm font-bold text-slate-500">
              {filtrados.length}{" "}
              {filtrados.length === 1
                ? "especialista disponible"
                : "especialistas disponibles"}
            </p>
          )}
        </div>

        {cargando ? (
          <div className="flex justify-center py-20">
            <div className="w-12 h-12 border-4 border-slate-200 border-t-indigo-600 rounded-full animate-spin"></div>
          </div>
        ) : filtrados.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-3xl border border-slate-200">
            <span className="text-6xl mb-4 block">🕵️‍♂️</span>
            <h3 className="text-2xl font-black text-slate-900 mb-2">
              No encontramos coincidencias
            </h3>
            <p className="text-slate-500 font-medium">
              Intenta ajustando tus filtros de búsqueda, profesión o ciudad.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {filtrados.map((prof) => (
              <Link
                href={`/p/${prof.id}`}
                key={prof.id}
                className="bg-white rounded-3xl border border-slate-200 overflow-hidden hover:shadow-xl transition-shadow group flex flex-col"
              >
                <div
                  className="h-24 w-full relative"
                  style={{ backgroundColor: prof.color_marca }}
                >
                  <div className="absolute inset-0 bg-black/10"></div>
                  <div className="absolute -bottom-8 left-6 w-20 h-20 bg-white rounded-full p-1 shadow-md flex items-center justify-center border-2 border-white text-2xl font-black text-slate-400">
                    {prof.nombre_completo.charAt(0).toUpperCase()}
                  </div>
                  <div className="absolute top-4 right-4 bg-white/90 backdrop-blur text-xs font-black uppercase tracking-wider px-3 py-1 rounded-full text-slate-700">
                    {prof.rol === "medico" ? "⚕️ Médico" : "🧠 Psicólogo"}
                  </div>
                </div>

                <div className="p-6 pt-12 flex-1 flex flex-col">
                  <h3 className="text-xl font-black text-slate-900 truncate mb-1 group-hover:text-indigo-600 transition-colors">
                    {prof.nombre_completo}
                  </h3>
                  <p className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-4">
                    {prof.especialidad}
                  </p>

                  {prof.bio && (
                    <p className="text-slate-600 text-sm mb-6 line-clamp-3 leading-relaxed">
                      {prof.bio}
                    </p>
                  )}

                  <div className="mt-auto pt-4 border-t border-slate-100 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                        Consulta
                      </p>
                      <p className="font-black text-slate-900">
                        ${prof.precio_consulta} USD
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                        Modalidad
                      </p>
                      <p className="font-bold text-slate-700">
                        {prof.modalidad}
                      </p>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* MODAL SMARTMATCH */}
      {modalSmartMatch && (
        <div className="fixed inset-0 bg-slate-900/90 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="h-2 bg-slate-100 w-full flex">
              <div
                className="bg-indigo-600 h-full transition-all duration-500"
                style={{ width: `${(pasoMatch / 4) * 100}%` }}
              ></div>
            </div>

            <div className="p-8 md:p-12 relative min-h-400px flex flex-col justify-center">
              <button
                onClick={() => setModalSmartMatch(false)}
                className="absolute top-6 right-6 text-slate-400 hover:text-rose-500 font-bold"
              >
                ✕
              </button>

              {pasoMatch === 1 && (
                <div className="animate-in slide-in-from-right-8 duration-300 text-center">
                  <span className="text-5xl mb-6 block">👤</span>
                  <h3 className="text-2xl md:text-3xl font-black text-slate-900 mb-8">
                    ¿Para quién es la consulta?
                  </h3>
                  <div className="flex flex-col gap-4 max-w-sm mx-auto">
                    {[
                      "Para mí (Adulto)",
                      "Para un adolescente",
                      "Para un niño",
                      "Terapia de Pareja",
                    ].map((op) => (
                      <button
                        key={op}
                        onClick={() => {
                          setMatchRespuestas((prev) => ({
                            ...prev,
                            paraQuien: op,
                          }));
                          setPasoMatch(2);
                        }}
                        className="w-full py-4 px-6 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-2xl text-slate-700 font-bold transition-all text-lg shadow-sm"
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {pasoMatch === 2 && (
                <div className="animate-in slide-in-from-right-8 duration-300 text-center">
                  <span className="text-5xl mb-6 block">💭</span>
                  <h3 className="text-2xl md:text-3xl font-black text-slate-900 mb-8">
                    ¿Cuál es el motivo principal?
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg mx-auto">
                    {[
                      "Ansiedad o Estrés",
                      "Tristeza / Depresión",
                      "Problemas Físicos",
                      "Problemas de Pareja",
                      "Desarrollo Personal",
                      "Dudas Médicas",
                      "Duelo",
                      "Otro motivo",
                    ].map((op) => (
                      <button
                        key={op}
                        onClick={() => {
                          setMatchRespuestas((prev) => ({
                            ...prev,
                            sintoma: op,
                          }));
                          setPasoMatch(3);
                        }}
                        className="py-4 px-6 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-2xl text-slate-700 font-bold transition-all shadow-sm"
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {pasoMatch === 3 && (
                <div className="animate-in slide-in-from-right-8 duration-300 text-center">
                  <span className="text-5xl mb-6 block">💎</span>
                  <h3 className="text-2xl md:text-3xl font-black text-slate-900 mb-8">
                    ¿Cuál es tu presupuesto por sesión?
                  </h3>
                  <div className="flex flex-col gap-4 max-w-sm mx-auto">
                    <button
                      onClick={() => ejecutarSmartMatch("bajo")}
                      className="w-full py-4 px-6 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-2xl text-slate-700 font-bold transition-all text-lg shadow-sm"
                    >
                      Menos de $30 USD
                    </button>
                    <button
                      onClick={() => ejecutarSmartMatch("medio")}
                      className="w-full py-4 px-6 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-2xl text-slate-700 font-bold transition-all text-lg shadow-sm"
                    >
                      Entre $30 y $60 USD
                    </button>
                    <button
                      onClick={() => ejecutarSmartMatch("alto")}
                      className="w-full py-4 px-6 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-2xl text-slate-700 font-bold transition-all text-lg shadow-sm"
                    >
                      Más de $60 USD (Especialistas Top)
                    </button>
                  </div>
                </div>
              )}

              {pasoMatch === 4 && (
                <div className="animate-in zoom-in-95 duration-500 w-full">
                  <div className="text-center mb-8">
                    <span className="inline-block bg-emerald-100 text-emerald-700 text-xs font-black tracking-widest uppercase px-4 py-1.5 rounded-full mb-4">
                      Análisis Completado
                    </span>
                    <h3 className="text-2xl font-black text-slate-900">
                      Tus Especialistas Recomendados
                    </h3>
                    <p className="text-slate-500 font-medium mt-2 text-sm">
                      {matchRespuestas.paraQuien} · {matchRespuestas.sintoma}
                    </p>
                  </div>

                  {matchResultados.length === 0 ? (
                    <p className="text-center text-slate-500 font-medium py-8">
                      Aún no hay especialistas verificados disponibles para esta
                      búsqueda.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-4">
                      {matchResultados.map((prof) => (
                        <Link
                          href={`/p/${prof.id}`}
                          key={prof.id}
                          className="flex items-center justify-between p-4 rounded-2xl border border-slate-200 bg-white hover:border-indigo-500 hover:shadow-lg transition-all group"
                        >
                          <div className="flex items-center gap-4">
                            <div
                              className="w-12 h-12 rounded-full flex items-center justify-center font-black text-white shadow-sm"
                              style={{ backgroundColor: prof.color_marca }}
                            >
                              {prof.nombre_completo.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <h4 className="font-black text-slate-900 group-hover:text-indigo-600 transition-colors">
                                {prof.nombre_completo}
                              </h4>
                              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                                {prof.especialidad} · ${prof.precio_consulta}{" "}
                                USD
                              </p>
                            </div>
                          </div>
                          <div className="bg-slate-100 text-slate-600 font-bold px-4 py-2 rounded-xl text-sm group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                            Ver Perfil
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}

                  <button
                    onClick={() => setModalSmartMatch(false)}
                    className="mt-8 w-full py-4 text-slate-500 font-bold hover:text-slate-800 transition-colors"
                  >
                    Cerrar y explorar manualmente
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
