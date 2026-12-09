"use client";

import { useEffect, useState, useCallback } from "react";
import { supabase } from "../../../../lib/supabase";
import { useEquipoAdmin } from "../../../context/EquipoAdminContext";

interface Cita {
  id: string;
  nombre_paciente: string;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  modalidad: string | null;
  estado: string | null;
}

type FiltroEstado =
  | "todas"
  | "pendientes"
  | "confirmadas"
  | "completadas"
  | "canceladas";

export default function GestionCitasAdministracionPage() {
  const { titularId, columnaTitular, tipoTitular, nombreTitular } =
    useEquipoAdmin();
  const esMedico = tipoTitular === "medico";

  const [citas, setCitas] = useState<Cita[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorUI, setErrorUI] = useState<string | null>(null);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroEstado>("todas");
  const [busqueda, setBusqueda] = useState("");

  const cargarCitas = useCallback(
    async (estaCancelado?: () => boolean) => {
      if (!titularId || !columnaTitular) return;

      try {
        const { data, error } = await supabase
          .from("citas")
          .select(
            "id, nombre_paciente, fecha, hora_inicio, hora_fin, modalidad, estado",
          )
          .eq(columnaTitular, titularId)
          .order("fecha", { ascending: false })
          .order("hora_inicio", { ascending: false });

        if (estaCancelado?.()) return;
        if (error) throw error;

        setErrorUI(null);
        setCitas((data as Cita[]) || []);
      } catch (err: unknown) {
        if (!estaCancelado?.()) {
          setErrorUI(
            err instanceof Error
              ? `Error al cargar las citas: ${err.message}`
              : "Error al cargar la agenda.",
          );
        }
      } finally {
        if (!estaCancelado?.()) setCargando(false);
      }
    },
    [titularId, columnaTitular],
  );

  useEffect(() => {
    let cancelado = false;
    const iniciar = async () => {
      await cargarCitas(() => cancelado);
    };
    void iniciar();
    return () => {
      cancelado = true;
    };
  }, [cargarCitas]);

  const cambiarEstadoCita = async (
    id: string,
    nuevoEstado: "confirmed" | "completed" | "cancelled",
  ) => {
    if (!titularId || !columnaTitular) return;

    const etiqueta =
      nuevoEstado === "confirmed"
        ? "CONFIRMAR"
        : nuevoEstado === "completed"
          ? "COMPLETAR"
          : "CANCELAR";

    if (!confirm(`¿Estás seguro de ${etiqueta} esta cita?`)) return;

    setProcesandoId(id);
    setErrorUI(null);

    try {
      const { error } = await supabase
        .from("citas")
        .update({ estado: nuevoEstado })
        .eq("id", id)
        .eq(columnaTitular, titularId);

      if (error) throw error;
      await cargarCitas();
    } catch (err: unknown) {
      setErrorUI(
        err instanceof Error
          ? `No se pudo actualizar la cita: ${err.message}`
          : "Error al actualizar el estado.",
      );
    } finally {
      setProcesandoId(null);
    }
  };

  const getEstadoBadge = (estado: string | null) => {
    const limpio = (estado || "").toLowerCase();
    switch (limpio) {
      case "confirmed":
      case "confirmada":
        return (
          <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1 rounded-full text-xs font-bold uppercase">
            Confirmada
          </span>
        );
      case "pending":
      case "pendiente":
        return (
          <span className="bg-amber-50 text-amber-700 border border-amber-200 px-3 py-1 rounded-full text-xs font-bold uppercase">
            Pendiente
          </span>
        );
      case "cancelled":
      case "cancelada":
      case "rejected":
        return (
          <span className="bg-rose-50 text-rose-700 border border-rose-200 px-3 py-1 rounded-full text-xs font-bold uppercase">
            Cancelada
          </span>
        );
      case "completed":
      case "completada":
        return (
          <span className="bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1 rounded-full text-xs font-bold uppercase">
            Completada
          </span>
        );
      default:
        return (
          <span className="bg-slate-100 text-slate-700 border border-slate-200 px-3 py-1 rounded-full text-xs font-bold uppercase">
            {estado || "Sin estado"}
          </span>
        );
    }
  };

  const citasFiltradas = citas.filter((cita) => {
    const est = (cita.estado || "").toLowerCase();
    const coincideEstado =
      filtro === "todas"
        ? true
        : filtro === "pendientes"
          ? est === "pending" || est === "pendiente"
          : filtro === "confirmadas"
            ? est === "confirmed" || est === "confirmada"
            : filtro === "completadas"
              ? est === "completed" || est === "completada"
              : est === "cancelled" ||
                est === "cancelada" ||
                est === "rejected";

    const coincideTexto =
      !busqueda.trim() ||
      (cita.nombre_paciente || "")
        .toLowerCase()
        .includes(busqueda.toLowerCase()) ||
      (cita.fecha || "").includes(busqueda.trim());

    return coincideEstado && coincideTexto;
  });

  const btnAccent = esMedico
    ? "bg-teal-700 hover:bg-teal-800"
    : "bg-indigo-600 hover:bg-indigo-700";

  return (
    <div className="w-full p-6 md:p-8 max-w-7xl mx-auto font-sans pb-20">
      <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">
            Gestión de Citas
          </h1>
          <p className="text-slate-500 mt-1 text-sm md:text-base">
            Agenda exclusiva de{" "}
            <span className="font-bold text-slate-700">{nombreTitular}</span>.
          </p>
        </div>

        <input
          type="text"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por paciente o fecha..."
          className="w-full md:w-72 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      {errorUI && (
        <div className="bg-red-50 text-red-700 p-4 rounded-xl font-bold mb-6 border border-red-200 text-sm">
          {errorUI}
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-6">
        {(
          [
            ["todas", "Todas"],
            ["pendientes", "Pendientes"],
            ["confirmadas", "Confirmadas"],
            ["completadas", "Completadas"],
            ["canceladas", "Canceladas"],
          ] as Array<[FiltroEstado, string]>
        ).map(([clave, label]) => (
          <button
            key={clave}
            onClick={() => setFiltro(clave)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              filtro === clave
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
        {cargando ? (
          <div className="p-12 text-center text-slate-500 flex flex-col items-center">
            <div className="w-9 h-9 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin mb-4" />
            Sincronizando agenda clínica...
          </div>
        ) : citasFiltradas.length === 0 ? (
          <div className="p-14 text-center text-slate-500 text-sm font-medium">
            No hay citas que coincidan con este filtro.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-400 text-xs border-b border-slate-100">
                  <th className="p-5 font-black uppercase tracking-wider">
                    Fecha y Hora
                  </th>
                  <th className="p-5 font-black uppercase tracking-wider">
                    Paciente y Modalidad
                  </th>
                  <th className="p-5 font-black uppercase tracking-wider">
                    Estado
                  </th>
                  <th className="p-5 font-black uppercase tracking-wider text-right">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {citasFiltradas.map((cita) => {
                  const est = (cita.estado || "").toLowerCase();
                  const ocupada = procesandoId === cita.id;
                  return (
                    <tr
                      key={cita.id}
                      className="hover:bg-slate-50/60 transition"
                    >
                      <td className="p-5">
                        <div className="font-bold text-slate-900">
                          {cita.fecha}
                        </div>
                        <div className="text-xs font-mono text-slate-500 mt-1">
                          {cita.hora_inicio?.slice(0, 5)} -{" "}
                          {cita.hora_fin?.slice(0, 5)}
                        </div>
                      </td>
                      <td className="p-5">
                        <div className="font-bold text-slate-800">
                          {cita.nombre_paciente}
                        </div>
                        <div
                          className={`text-xs font-bold inline-block px-2 py-0.5 rounded mt-1 ${
                            esMedico
                              ? "bg-teal-50 text-teal-700"
                              : "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          {cita.modalidad || "Consulta"}
                        </div>
                      </td>
                      <td className="p-5">{getEstadoBadge(cita.estado)}</td>
                      <td className="p-5 text-right">
                        <div className="flex justify-end gap-2 items-center">
                          {(est === "pending" || est === "pendiente") && (
                            <>
                              <button
                                onClick={() =>
                                  cambiarEstadoCita(cita.id, "confirmed")
                                }
                                disabled={ocupada}
                                className={`${btnAccent} text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm disabled:opacity-50`}
                              >
                                {ocupada ? "..." : "Confirmar"}
                              </button>
                              <button
                                onClick={() =>
                                  cambiarEstadoCita(cita.id, "cancelled")
                                }
                                disabled={ocupada}
                                className="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50"
                              >
                                Cancelar
                              </button>
                            </>
                          )}

                          {(est === "confirmed" || est === "confirmada") && (
                            <>
                              <button
                                onClick={() =>
                                  cambiarEstadoCita(cita.id, "completed")
                                }
                                disabled={ocupada}
                                className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm disabled:opacity-50"
                              >
                                {ocupada ? "..." : "Completar"}
                              </button>
                              <button
                                onClick={() =>
                                  cambiarEstadoCita(cita.id, "cancelled")
                                }
                                disabled={ocupada}
                                className="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50"
                              >
                                Cancelar
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
