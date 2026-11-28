"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "../../lib/supabase";

export interface CodigoCIE10 {
  codigo: string;
  descripcion: string;
  capitulo: string;
  area: "medicina" | "psicologia" | "ambas";
}

type FiltroArea = "medicina" | "psicologia" | "todos";

interface SelectorCIE10Props {
  label?: string;
  value: string;
  onChange: (valor: string) => void;
  onSelectCodigo?: (item: CodigoCIE10) => void;
  placeholder?: string;
  rol?: "medico" | "psicologo";
  required?: boolean;
  helperText?: string;
}

export default function SelectorCIE10({
  label = "Diagnóstico (CIE-10)",
  value,
  onChange,
  onSelectCodigo,
  placeholder,
  rol = "medico",
  required = false,
  helperText,
}: SelectorCIE10Props) {
  const isMedico = rol === "medico";
  const areaInicial: FiltroArea = isMedico ? "medicina" : "psicologia";

  const [modalAbierto, setModalAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [filtroArea, setFiltroArea] = useState<FiltroArea>(areaInicial);
  const [resultados, setResultados] = useState<CodigoCIE10[]>([]);
  const [cargando, setCargando] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // Autocompletado rápido directo en el input
  const [dropdownAbierto, setDropdownAbierto] = useState(false);
  const [sugerenciasRapidas, setSugerenciasRapidas] = useState<CodigoCIE10[]>(
    [],
  );
  const [cargandoRapido, setCargandoRapido] = useState(false);

  const contenedorRef = useRef<HTMLDivElement>(null);
  const debounceModalRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debounceRapidoRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const theme = isMedico
    ? {
        ring: "focus:ring-teal-500",
        btnOutline: "border-teal-600 text-teal-700 hover:bg-teal-50",
        btnSolid: "bg-teal-600 hover:bg-teal-700 text-white",
        badge: "bg-teal-50 text-teal-700 border-teal-200",
        chipActive: "bg-teal-600 text-white border-teal-600",
        spinner: "border-teal-200 border-t-teal-600",
      }
    : {
        ring: "focus:ring-indigo-500",
        btnOutline: "border-indigo-600 text-indigo-700 hover:bg-indigo-50",
        btnSolid: "bg-indigo-600 hover:bg-indigo-700 text-white",
        badge: "bg-indigo-50 text-indigo-700 border-indigo-200",
        chipActive: "bg-indigo-600 text-white border-indigo-600",
        spinner: "border-indigo-200 border-t-indigo-600",
      };

  const consultarCatalogo = useCallback(
    async (
      termino: string,
      area: FiltroArea,
      limite: number,
    ): Promise<CodigoCIE10[]> => {
      let query = supabase
        .from("catalogo_cie10")
        .select("codigo, descripcion, capitulo, area")
        .eq("activo", true)
        .order("codigo", { ascending: true })
        .limit(limite);

      if (area === "medicina") {
        query = query.in("area", ["medicina", "ambas"]);
      } else if (area === "psicologia") {
        query = query.in("area", ["psicologia", "ambas"]);
      }

      const limpio = termino.trim().replace(/,/g, "");
      if (limpio.length > 0) {
        query = query.or(
          `codigo.ilike.%${limpio}%,descripcion.ilike.%${limpio}%`,
        );
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data as CodigoCIE10[]) || [];
    },
    [],
  );

  // Cerrar desplegable rápido al hacer clic fuera
  useEffect(() => {
    const manejarClickFuera = (e: MouseEvent) => {
      if (
        contenedorRef.current &&
        !contenedorRef.current.contains(e.target as Node)
      ) {
        setDropdownAbierto(false);
      }
    };
    document.addEventListener("mousedown", manejarClickFuera);
    return () => document.removeEventListener("mousedown", manejarClickFuera);
  }, []);

  // Búsqueda dentro del modal completo
  useEffect(() => {
    if (!modalAbierto) return;
    if (debounceModalRef.current) clearTimeout(debounceModalRef.current);

    debounceModalRef.current = setTimeout(async () => {
      setCargando(true);
      setErrorMsg("");
      try {
        const data = await consultarCatalogo(busqueda, filtroArea, 60);
        setResultados(data);
      } catch (err: unknown) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "No se pudo consultar el catálogo CIE-10.",
        );
        setResultados([]);
      } finally {
        setCargando(false);
      }
    }, 220);

    return () => {
      if (debounceModalRef.current) clearTimeout(debounceModalRef.current);
    };
  }, [modalAbierto, busqueda, filtroArea, consultarCatalogo]);

  // Búsqueda rápida mientras escribe en el input principal
  const manejarCambioInput = (texto: string) => {
    onChange(texto);

    if (debounceRapidoRef.current) clearTimeout(debounceRapidoRef.current);

    const limpio = texto.trim();
    if (limpio.length < 2) {
      setSugerenciasRapidas([]);
      setDropdownAbierto(false);
      return;
    }

    debounceRapidoRef.current = setTimeout(async () => {
      setCargandoRapido(true);
      try {
        const data = await consultarCatalogo(limpio, areaInicial, 8);
        setSugerenciasRapidas(data);
        setDropdownAbierto(true);
      } catch {
        setSugerenciasRapidas([]);
      } finally {
        setCargandoRapido(false);
      }
    }, 250);
  };

  const seleccionarCodigo = (item: CodigoCIE10) => {
    onChange(`${item.codigo} - ${item.descripcion}`);
    onSelectCodigo?.(item);
    setDropdownAbierto(false);
    setModalAbierto(false);
  };

  const abrirModal = () => {
    setFiltroArea(areaInicial);
    setBusqueda("");
    setDropdownAbierto(false);
    setModalAbierto(true);
  };

  const filtrosOrdenados: { key: FiltroArea; label: string }[] = isMedico
    ? [
        { key: "medicina", label: "Medicina" },
        { key: "psicologia", label: "Salud Mental (F)" },
        { key: "todos", label: "Todos (11,052)" },
      ]
    : [
        { key: "psicologia", label: "Salud Mental (F)" },
        { key: "medicina", label: "Medicina" },
        { key: "todos", label: "Todos (11,052)" },
      ];

  return (
    <div ref={contenedorRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-2">
        <label className="block text-sm font-bold text-slate-700">
          {label}
          {required ? " *" : ""}
        </label>
        <button
          type="button"
          onClick={abrirModal}
          className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border transition-colors ${theme.btnOutline}`}
        >
          <svg
            className="w-3.5 h-3.5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2.2}
              d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"
            />
          </svg>
          Catálogo CIE-10
        </button>
      </div>

      <div className="relative">
        <input
          type="text"
          required={required}
          value={value}
          onChange={(e) => manejarCambioInput(e.target.value)}
          onFocus={() => {
            if (sugerenciasRapidas.length > 0) setDropdownAbierto(true);
          }}
          placeholder={
            placeholder ||
            (isMedico
              ? "Ej. J00 - Rinofaringitis aguda o busca por nombre..."
              : "Ej. F41.1 - Trastorno de ansiedad generalizada...")
          }
          className={`w-full px-4 py-3 pr-10 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 ${theme.ring} outline-none transition-all text-slate-800 font-medium`}
        />

        {value.trim().length > 0 && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              setSugerenciasRapidas([]);
              setDropdownAbierto(false);
            }}
            title="Limpiar diagnóstico"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-sm font-bold"
          >
            ✕
          </button>
        )}

        {/* DESPLEGABLE DE AUTOCOMPLETADO RÁPIDO */}
        {dropdownAbierto && (
          <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-40 max-h-72 overflow-y-auto">
            {cargandoRapido ? (
              <div className="p-4 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
                <div
                  className={`w-4 h-4 border-2 rounded-full animate-spin ${theme.spinner}`}
                />
                Buscando en CIE-10...
              </div>
            ) : sugerenciasRapidas.length === 0 ? (
              <div className="p-3.5 text-xs text-slate-500 flex items-center justify-between gap-2">
                <span>Sin coincidencias en tu área principal.</span>
                <button
                  type="button"
                  onClick={() => {
                    setBusqueda(value.trim());
                    setFiltroArea("todos");
                    setDropdownAbierto(false);
                    setModalAbierto(true);
                  }}
                  className="font-bold underline text-slate-700"
                >
                  Buscar en todos
                </button>
              </div>
            ) : (
              sugerenciasRapidas.map((item) => (
                <button
                  key={item.codigo}
                  type="button"
                  onClick={() => seleccionarCodigo(item)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 border-b border-slate-100 last:border-b-0 flex items-start gap-3 transition-colors"
                >
                  <span
                    className={`shrink-0 text-xs font-black px-2 py-0.5 rounded-md border mt-0.5 ${theme.badge}`}
                  >
                    {item.codigo}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-800 leading-snug">
                      {item.descripcion}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {item.capitulo}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {helperText ? (
        <p className="text-xs text-slate-400 mt-1.5 font-medium">
          {helperText}
        </p>
      ) : null}

      {/* MODAL EXPLORADOR COMPLETO CIE-10 */}
      {modalAbierto && (
        <div className="fixed inset-0 bg-slate-900/60 z-[70] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl border border-slate-100 overflow-hidden">
            <div className="p-5 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xl font-black text-slate-900">
                  Catálogo Oficial CIE-10
                </h3>
                <p className="text-xs font-medium text-slate-500 mt-0.5">
                  Busca por código (ej. J00, F41.1, E11) o por nombre clínico
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalAbierto(false)}
                className="text-slate-400 hover:text-red-500 bg-white p-2 rounded-full shadow-sm transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="p-5 pb-3 space-y-3 border-b border-slate-100">
              <div className="relative">
                <input
                  type="text"
                  autoFocus
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Escribe código o diagnóstico (ej. ansiedad, gastritis, J03.9, F32.1)..."
                  className={`w-full px-4 py-3 pr-10 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 ${theme.ring} outline-none text-sm font-medium text-slate-800`}
                />
                {busqueda.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setBusqueda("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-sm font-bold"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {filtrosOrdenados.map((op) => {
                  const activo = filtroArea === op.key;
                  return (
                    <button
                      key={op.key}
                      type="button"
                      onClick={() => setFiltroArea(op.key)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                        activo
                          ? theme.chipActive
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {op.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {errorMsg ? (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm font-semibold text-red-700">
                  {errorMsg}
                </div>
              ) : cargando ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3">
                  <div
                    className={`w-8 h-8 border-4 rounded-full animate-spin ${theme.spinner}`}
                  />
                  <span className="text-xs font-semibold text-slate-500">
                    Consultando catálogo CIE-10...
                  </span>
                </div>
              ) : resultados.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-sm font-bold text-slate-700">
                    No se encontraron coincidencias
                  </p>
                  <p className="text-xs text-slate-500">
                    Prueba otro término o selecciona el filtro
                    &quot;Todos&quot;.
                  </p>
                  {busqueda.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange(busqueda.trim());
                        setModalAbierto(false);
                      }}
                      className={`px-4 py-2 rounded-xl text-xs font-bold ${theme.btnSolid}`}
                    >
                      Usar &quot;{busqueda.trim()}&quot; manualmente
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {resultados.map((item) => (
                    <button
                      key={item.codigo}
                      type="button"
                      onClick={() => seleccionarCodigo(item)}
                      className="w-full text-left p-3 hover:bg-slate-50 rounded-xl flex items-start justify-between gap-3 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`shrink-0 text-xs font-black px-2.5 py-1 rounded-lg border mt-0.5 ${theme.badge}`}
                        >
                          {item.codigo}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 leading-snug">
                            {item.descripcion}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 truncate">
                            {item.capitulo}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-bold text-slate-400 self-center">
                        Elegir →
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
