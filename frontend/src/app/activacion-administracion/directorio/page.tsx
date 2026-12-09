"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../../../lib/supabase";
import { useEquipoAdmin } from "../../../context/EquipoAdminContext";

interface PacienteRow {
  id: string;
  nombre_completo: string | null;
  nombres: string | null;
  apellidos: string | null;
  email: string | null;
  telefono: string | null;
  identificacion: string | null;
}

const obtenerNombreVisible = (p: PacienteRow) => {
  const completo = (p.nombre_completo || "").trim();
  if (completo) return completo;
  const unido = `${p.nombres || ""} ${p.apellidos || ""}`.trim();
  return unido || "Paciente sin nombre";
};

export default function DirectorioAdministracionPage() {
  const { titularId, columnaTitular, tipoTitular, nombreTitular } =
    useEquipoAdmin();
  const esMedico = tipoTitular === "medico";

  const [pacientes, setPacientes] = useState<PacienteRow[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorUI, setErrorUI] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");

  useEffect(() => {
    let cancelado = false;

    const cargarDirectorio = async () => {
      if (!titularId || !columnaTitular) return;

      try {
        const { data, error } = await supabase
          .from("pacientes")
          .select(
            "id, nombre_completo, nombres, apellidos, email, telefono, identificacion",
          )
          .eq(columnaTitular, titularId)
          .order("creado_en", { ascending: false });

        if (cancelado) return;
        if (error) throw error;

        setErrorUI(null);
        setPacientes((data as PacienteRow[]) || []);
      } catch (err: unknown) {
        if (!cancelado) {
          setErrorUI(
            err instanceof Error
              ? `Error cargando directorio: ${err.message}`
              : "No se pudo cargar el directorio de pacientes.",
          );
        }
      } finally {
        if (!cancelado) setCargando(false);
      }
    };

    void cargarDirectorio();

    return () => {
      cancelado = true;
    };
  }, [titularId, columnaTitular]);

  const pacientesFiltrados = pacientes.filter((p) => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return true;
    const nombre = obtenerNombreVisible(p).toLowerCase();
    return (
      nombre.includes(q) ||
      (p.email || "").toLowerCase().includes(q) ||
      (p.identificacion || "").toLowerCase().includes(q) ||
      (p.telefono || "").toLowerCase().includes(q)
    );
  });

  const avatarClases = esMedico
    ? "bg-teal-100 text-teal-800"
    : "bg-indigo-100 text-indigo-800";

  return (
    <div className="w-full p-6 md:p-8 max-w-7xl mx-auto font-sans pb-20">
      <div className="mb-8 flex flex-col md:flex-row md:justify-between md:items-end gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">
            Directorio de Pacientes
          </h1>
          <p className="text-slate-500 mt-1 text-sm md:text-base">
            Pacientes exclusivos de{" "}
            <span className="font-bold text-slate-700">{nombreTitular}</span>.
          </p>
        </div>

        <input
          type="text"
          placeholder="Buscar por nombre, correo, cédula..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          className="w-full md:w-80 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
        />
      </div>

      {errorUI && (
        <div className="bg-red-50 text-red-700 p-4 rounded-xl font-bold mb-6 border border-red-200 text-sm">
          {errorUI}
        </div>
      )}

      <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
          <h2 className="text-sm font-black uppercase tracking-wider text-slate-700">
            Listado General
          </h2>
          <span
            className={`text-xs font-black px-3 py-1 rounded-full ${avatarClases}`}
          >
            Total: {pacientes.length}
          </span>
        </div>

        {cargando ? (
          <div className="p-12 text-center text-slate-500 flex flex-col items-center">
            <div className="w-9 h-9 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin mb-4" />
            Cargando pacientes del consultorio...
          </div>
        ) : pacientesFiltrados.length === 0 ? (
          <div className="p-14 text-center text-slate-500 text-sm font-medium">
            No se encontraron pacientes.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-white text-slate-400 text-xs border-b border-slate-100 uppercase font-black">
                  <th className="p-5">ID / Identificación</th>
                  <th className="p-5">Paciente</th>
                  <th className="p-5 text-right">Contacto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pacientesFiltrados.map((paciente) => {
                  const nombreVisible = obtenerNombreVisible(paciente);
                  return (
                    <tr
                      key={paciente.id}
                      className="hover:bg-slate-50/70 transition"
                    >
                      <td className="p-5">
                        <p className="font-mono text-xs font-bold text-slate-700">
                          {paciente.identificacion ||
                            `#${paciente.id.slice(0, 8)}`}
                        </p>
                      </td>
                      <td className="p-5">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-base shrink-0 ${avatarClases}`}
                          >
                            {nombreVisible.charAt(0).toUpperCase()}
                          </div>
                          <div className="font-bold text-slate-900">
                            {nombreVisible}
                          </div>
                        </div>
                      </td>
                      <td className="p-5 text-right text-slate-600 text-xs">
                        <p className="font-bold text-slate-800">
                          {paciente.email || "Sin correo"}
                        </p>
                        {paciente.telefono && (
                          <p className="text-slate-500 mt-0.5">
                            {paciente.telefono}
                          </p>
                        )}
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
