"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "../../../lib/supabase";
import { useEquipoAdmin } from "../../context/EquipoAdminContext";
import { Users, Calendar, Plus, FileText, CheckCircle } from "lucide-react";
import Link from "next/link";

interface CitaResumen {
  id: string;
  nombre_paciente: string;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  modalidad: string | null;
  estado: string | null;
}

const obtenerFechaHoyEcuador = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const sumarMinutosAHora = (hora: string, minutos: number): string => {
  const [h, m] = hora.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "";
  const totalMin = Math.min(23 * 60 + 59, h * 60 + m + minutos);
  const hh = String(Math.floor(totalMin / 60)).padStart(2, "0");
  const mm = String(totalMin % 60).padStart(2, "0");
  return `${hh}:${mm}`;
};

const badgeEstadoCita = (estado: string | null) => {
  const limpio = (estado || "").toLowerCase();
  switch (limpio) {
    case "confirmed":
    case "confirmada":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "pending":
    case "pendiente":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "cancelled":
    case "cancelada":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "completed":
    case "completada":
      return "bg-blue-50 text-blue-700 border-blue-200";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
};

export default function DashboardAdministracionResumen() {
  const { titularId, columnaTitular, tipoTitular, nombreTitular, tenantId } =
    useEquipoAdmin();

  const esMedico = tipoTitular === "medico";

  const [cargandoDatos, setCargandoDatos] = useState(true);
  const [guardandoCita, setGuardandoCita] = useState(false);
  const [mostrarModal, setMostrarModal] = useState(false);
  const [errorUI, setErrorUI] = useState<string | null>(null);
  const [errorModal, setErrorModal] = useState<string | null>(null);

  const [citasRecientes, setCitasRecientes] = useState<CitaResumen[]>([]);
  const [metricas, setMetricas] = useState({
    pacientes: 0,
    citasHoy: 0,
    pagosEnRevision: 0,
  });

  const [formulario, setFormulario] = useState({
    nombre_paciente: "",
    paciente_correo: "",
    paciente_telefono: "",
    fecha: obtenerFechaHoyEcuador(),
    hora_inicio: "09:00",
    hora_fin: "10:00",
    modalidad: "Presencial",
  });

  const cargarResumen = useCallback(
    async (estaCancelado?: () => boolean) => {
      if (!titularId || !columnaTitular) return;

      try {
        const hoyEcuador = obtenerFechaHoyEcuador();

        const [resCitas, resHoy, resPacientes, resPagosRev] = await Promise.all(
          [
            supabase
              .from("citas")
              .select(
                "id, nombre_paciente, fecha, hora_inicio, hora_fin, modalidad, estado",
              )
              .eq(columnaTitular, titularId)
              .gte("fecha", hoyEcuador)
              .order("fecha", { ascending: true })
              .order("hora_inicio", { ascending: true })
              .limit(8),
            supabase
              .from("citas")
              .select("id", { count: "exact", head: true })
              .eq(columnaTitular, titularId)
              .eq("fecha", hoyEcuador)
              .not("estado", "in", "(cancelled,cancelada,rejected)"),
            supabase
              .from("pacientes")
              .select("id", { count: "exact", head: true })
              .eq(columnaTitular, titularId),
            supabase
              .from("recaudacion_pacientes")
              .select("id", { count: "exact", head: true })
              .eq(columnaTitular, titularId)
              .eq("estado_pago", "under_review"),
          ],
        );

        if (estaCancelado?.()) return;

        if (resCitas.error) throw resCitas.error;

        setErrorUI(null);
        setCitasRecientes((resCitas.data as CitaResumen[]) || []);
        setMetricas({
          pacientes: resPacientes.count || 0,
          citasHoy: resHoy.count || 0,
          pagosEnRevision: resPagosRev.count || 0,
        });
      } catch (err: unknown) {
        if (!estaCancelado?.()) {
          setErrorUI(
            err instanceof Error
              ? `Error cargando resumen: ${err.message}`
              : "No se pudo cargar el resumen del consultorio.",
          );
        }
      } finally {
        if (!estaCancelado?.()) {
          setCargandoDatos(false);
        }
      }
    },
    [titularId, columnaTitular],
  );

  useEffect(() => {
    let cancelado = false;

    const iniciar = async () => {
      await cargarResumen(() => cancelado);
    };

    void iniciar();

    return () => {
      cancelado = true;
    };
  }, [cargarResumen]);

  const manejarCambio = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target;
    setFormulario((prev) => {
      if (name === "hora_inicio") {
        const sugerida = sumarMinutosAHora(value, 60);
        return {
          ...prev,
          hora_inicio: value,
          hora_fin:
            !prev.hora_fin || prev.hora_fin <= value ? sugerida : prev.hora_fin,
        };
      }
      return { ...prev, [name]: value };
    });
  };

  const agendarCitaManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titularId || !columnaTitular) return;

    setErrorModal(null);

    const nombreLimpio = formulario.nombre_paciente.trim();
    if (nombreLimpio.length < 2) {
      setErrorModal("Ingresa el nombre completo del paciente.");
      return;
    }

    if (formulario.hora_fin <= formulario.hora_inicio) {
      setErrorModal("La hora de fin debe ser posterior a la hora de inicio.");
      return;
    }

    setGuardandoCita(true);

    try {
      // Verificar solapamiento en la agenda del titular
      const { data: existentes } = await supabase
        .from("citas")
        .select("id, hora_inicio, hora_fin, estado")
        .eq(columnaTitular, titularId)
        .eq("fecha", formulario.fecha)
        .not("estado", "in", "(cancelled,cancelada,rejected)");

      const hayCruce = (existentes || []).some((c) => {
        const inicioExist = (c.hora_inicio || "").slice(0, 5);
        const finExist = (c.hora_fin || "").slice(0, 5);
        return (
          inicioExist < formulario.hora_fin && finExist > formulario.hora_inicio
        );
      });

      if (hayCruce) {
        setErrorModal(
          "Ya existe una cita activa en ese horario para el especialista. Elige otra franja.",
        );
        return;
      }

      const payload: Record<string, string | null> = {
        [columnaTitular]: titularId,
        nombre_paciente: nombreLimpio,
        fecha: formulario.fecha,
        hora_inicio: formulario.hora_inicio,
        hora_fin: formulario.hora_fin,
        modalidad: formulario.modalidad,
        estado: "confirmed",
        paciente_correo: formulario.paciente_correo.trim() || null,
        paciente_telefono: formulario.paciente_telefono.trim() || null,
        tenant_id: tenantId,
      };

      const { error } = await supabase.from("citas").insert([payload]);

      if (error) throw error;

      setMostrarModal(false);
      setFormulario({
        nombre_paciente: "",
        paciente_correo: "",
        paciente_telefono: "",
        fecha: obtenerFechaHoyEcuador(),
        hora_inicio: "09:00",
        hora_fin: "10:00",
        modalidad: "Presencial",
      });

      await cargarResumen();
    } catch (err: unknown) {
      setErrorModal(
        err instanceof Error
          ? `No se pudo agendar la cita: ${err.message}`
          : "Hubo un error al agendar la cita.",
      );
    } finally {
      setGuardandoCita(false);
    }
  };

  const btnPrimary = esMedico
    ? "bg-teal-700 hover:bg-teal-800"
    : "bg-indigo-600 hover:bg-indigo-700";

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto pb-20">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">
            Panel de Administración
          </h1>
          <p className="text-slate-500 mt-1 text-sm md:text-base">
            Gestión operativa de agenda, pacientes y cobros para{" "}
            <span className="font-bold text-slate-700">{nombreTitular}</span>.
          </p>
        </div>
        <button
          onClick={() => {
            setErrorModal(null);
            setMostrarModal(true);
          }}
          disabled={!titularId}
          className={`${btnPrimary} text-white px-5 py-2.5 rounded-xl font-bold transition-colors shadow-sm flex items-center gap-2 disabled:opacity-50`}
        >
          <Plus className="w-5 h-5" />
          Agendar Rápido
        </button>
      </div>

      {errorUI && (
        <div className="bg-red-50 text-red-700 p-4 rounded-2xl font-bold mb-6 border border-red-200 text-sm">
          {errorUI}
        </div>
      )}

      {/* Métricas reales */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
        <Link
          href="/dashboard-administracion/directorio"
          className="bg-white hover:bg-slate-50/70 transition-colors p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4"
        >
          <div className="bg-blue-50 p-4 rounded-xl">
            <Users className="w-7 h-7 text-blue-600" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">
              Pacientes
            </p>
            <p className="text-2xl font-black text-slate-900">
              {cargandoDatos ? "—" : metricas.pacientes}
            </p>
          </div>
        </Link>

        <Link
          href="/dashboard-administracion/citas"
          className="bg-white hover:bg-slate-50/70 transition-colors p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4"
        >
          <div className="bg-emerald-50 p-4 rounded-xl">
            <Calendar className="w-7 h-7 text-emerald-600" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">
              Citas Hoy
            </p>
            <p className="text-2xl font-black text-slate-900">
              {cargandoDatos ? "—" : metricas.citasHoy}
            </p>
          </div>
        </Link>

        <Link
          href="/dashboard-administracion/recaudacion"
          className="bg-white hover:bg-amber-50/40 transition-colors p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4"
        >
          <div className="bg-amber-50 p-4 rounded-xl">
            <CheckCircle className="w-7 h-7 text-amber-600" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">
              Pagos por Revisar
            </p>
            <p className="text-2xl font-black text-amber-700">
              {cargandoDatos ? "—" : metricas.pagosEnRevision}
            </p>
          </div>
        </Link>

        <Link
          href="/dashboard-administracion/facturacion"
          className="bg-white hover:bg-indigo-50/40 transition-colors p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4"
        >
          <div className="bg-indigo-50 p-4 rounded-xl">
            <FileText className="w-7 h-7 text-indigo-600" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">
              Comprobantes
            </p>
            <p className="text-sm font-black text-indigo-700 mt-1">
              Ir a Facturación SRI →
            </p>
          </div>
        </Link>
      </div>

      {/* Próximas citas */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-base font-black text-slate-900">
            Próximas Citas Programadas
          </h2>
          <Link
            href="/dashboard-administracion/citas"
            className="text-xs font-bold text-slate-500 hover:text-slate-900"
          >
            Ver agenda completa →
          </Link>
        </div>

        {cargandoDatos ? (
          <div className="p-12 flex justify-center">
            <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin" />
          </div>
        ) : citasRecientes.length === 0 ? (
          <div className="p-12 text-center text-slate-500 text-sm font-medium">
            No hay citas próximas programadas desde hoy.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-[11px] uppercase text-slate-400 font-black">
                  <th className="py-3.5 px-6">Fecha</th>
                  <th className="py-3.5 px-6">Horario</th>
                  <th className="py-3.5 px-6">Paciente</th>
                  <th className="py-3.5 px-6">Modalidad</th>
                  <th className="py-3.5 px-6 text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {citasRecientes.map((cita) => (
                  <tr key={cita.id} className="hover:bg-slate-50/60">
                    <td className="py-4 px-6 font-bold text-slate-900">
                      {cita.fecha}
                    </td>
                    <td className="py-4 px-6 text-slate-600 font-mono text-xs">
                      {cita.hora_inicio?.slice(0, 5)} -{" "}
                      {cita.hora_fin?.slice(0, 5)}
                    </td>
                    <td className="py-4 px-6 font-bold text-slate-800">
                      {cita.nombre_paciente}
                    </td>
                    <td className="py-4 px-6 text-slate-600">
                      {cita.modalidad || "Consulta"}
                    </td>
                    <td className="py-4 px-6 text-right">
                      <span
                        className={`text-[11px] font-black uppercase px-2.5 py-1 rounded-full border ${badgeEstadoCita(cita.estado)}`}
                      >
                        {cita.estado || "pendiente"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Agendar Rápido */}
      {mostrarModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center">
              <h2 className="text-lg font-black text-slate-900">
                Agendar Nueva Cita
              </h2>
              <button
                type="button"
                onClick={() => setMostrarModal(false)}
                disabled={guardandoCita}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-full hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={agendarCitaManual}
              className="p-6 space-y-4 bg-slate-50"
            >
              {errorModal && (
                <div className="bg-rose-50 text-rose-700 p-3 rounded-xl text-xs font-bold border border-rose-200">
                  {errorModal}
                </div>
              )}

              <div>
                <label className="block text-xs uppercase tracking-wider text-slate-500 mb-1 font-bold">
                  Nombre del Paciente *
                </label>
                <input
                  type="text"
                  name="nombre_paciente"
                  required
                  placeholder="Ej. Juan Pérez"
                  value={formulario.nombre_paciente}
                  onChange={manejarCambio}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 bg-white text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-slate-500 mb-1 font-bold">
                    Fecha *
                  </label>
                  <input
                    type="date"
                    name="fecha"
                    required
                    value={formulario.fecha}
                    onChange={manejarCambio}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider text-slate-500 mb-1 font-bold">
                    Modalidad *
                  </label>
                  <select
                    name="modalidad"
                    value={formulario.modalidad}
                    onChange={manejarCambio}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 bg-white text-sm"
                  >
                    <option value="Presencial">Presencial</option>
                    <option value="Virtual">Virtual</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-slate-500 mb-1 font-bold">
                    Hora Inicio *
                  </label>
                  <input
                    type="time"
                    name="hora_inicio"
                    required
                    value={formulario.hora_inicio}
                    onChange={manejarCambio}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider text-slate-500 mb-1 font-bold">
                    Hora Fin *
                  </label>
                  <input
                    type="time"
                    name="hora_fin"
                    required
                    value={formulario.hora_fin}
                    onChange={manejarCambio}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 bg-white text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-slate-500 mb-1 font-bold">
                    Correo (opcional)
                  </label>
                  <input
                    type="email"
                    name="paciente_correo"
                    placeholder="paciente@correo.com"
                    value={formulario.paciente_correo}
                    onChange={manejarCambio}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider text-slate-500 mb-1 font-bold">
                    Teléfono (opcional)
                  </label>
                  <input
                    type="tel"
                    name="paciente_telefono"
                    placeholder="099..."
                    value={formulario.paciente_telefono}
                    onChange={manejarCambio}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-indigo-500 outline-none text-slate-800 bg-white text-sm"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-3 items-center">
                <button
                  type="button"
                  onClick={() => setMostrarModal(false)}
                  disabled={guardandoCita}
                  className="text-slate-500 hover:text-slate-800 font-bold px-4 py-2 text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoCita}
                  className={`${btnPrimary} text-white px-6 py-2.5 rounded-xl font-bold transition-colors disabled:opacity-60 text-sm`}
                >
                  {guardandoCita ? "Agendando..." : "Confirmar Cita"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
