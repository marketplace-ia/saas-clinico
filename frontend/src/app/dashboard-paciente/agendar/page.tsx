"use client";

import { useState, useEffect } from "react";
import { supabase } from "../../../../lib/supabase";
import { useRouter } from "next/navigation";

type TipoEspecialista = "medico" | "psicologo";

interface Especialista {
  clave: string; // "medico:<uuid>" | "psicologo:<uuid>"
  id: string;
  tipo: TipoEspecialista;
  nombres: string;
  apellidos: string;
  especialidad: string;
  precio_consulta: number;
}

const obtenerFechaHoyEcuador = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

export default function AgendarCitaPage() {
  const router = useRouter();

  const [paso, setPaso] = useState(1);
  const [cargando, setCargando] = useState(false);
  const [cargandoLista, setCargandoLista] = useState(true);
  const [mensaje, setMensaje] = useState({ tipo: "", texto: "" });
  const [pacienteInfo, setPacienteInfo] = useState({
    id: "",
    email: "",
    nombre: "Paciente Web",
    telefono: "",
  });

  const [horasOcupadas, setHorasOcupadas] = useState<string[]>([]);
  const [especialistas, setEspecialistas] = useState<Especialista[]>([]);

  const [cita, setCita] = useState({
    especialistaClave: "",
    fecha: "",
    hora: "",
    motivo: "",
  });

  useEffect(() => {
    let cancelado = false;

    const cargarDatosIniciales = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (cancelado) return;

        if (user?.email) {
          const { data: rolUser } = await supabase
            .from("roles_usuarios")
            .select("nombre, telefono")
            .eq("correo", user.email)
            .maybeSingle();

          if (!cancelado) {
            setPacienteInfo({
              id: user.id,
              email: user.email,
              nombre:
                rolUser?.nombre?.trim() ||
                user.email.split("@")[0].toUpperCase(),
              telefono: rolUser?.telefono || "",
            });
          }
        }

        const [resMedicos, resPsicologos] = await Promise.all([
          supabase
            .from("perfil_medico")
            .select(
              "medico_id, nombres, apellidos, especialidad, precio_consulta",
            )
            .eq("estado_verificacion", "aprobado")
            .order("nombres", { ascending: true }),
          supabase
            .from("perfil_psicologo")
            .select(
              "psicologo_id, nombres, apellidos, especialidad, precio_consulta",
            )
            .eq("estado_verificacion", "aprobado")
            .order("nombres", { ascending: true }),
        ]);

        if (cancelado) return;

        const medicosMapeados: Especialista[] = (resMedicos.data || []).map(
          (m) => ({
            clave: `medico:${m.medico_id}`,
            id: m.medico_id,
            tipo: "medico",
            nombres: m.nombres || "",
            apellidos: m.apellidos || "",
            especialidad: m.especialidad || "Medicina General",
            precio_consulta: Number(m.precio_consulta || 40),
          }),
        );

        const psicologosMapeados: Especialista[] = (
          resPsicologos.data || []
        ).map((p) => ({
          clave: `psicologo:${p.psicologo_id}`,
          id: p.psicologo_id,
          tipo: "psicologo",
          nombres: p.nombres || "",
          apellidos: p.apellidos || "",
          especialidad: p.especialidad || "Psicología General",
          precio_consulta: Number(p.precio_consulta || 50),
        }));

        setEspecialistas([...medicosMapeados, ...psicologosMapeados]);
      } catch (err) {
        console.error("Error cargando especialistas:", err);
      } finally {
        if (!cancelado) setCargandoLista(false);
      }
    };

    void cargarDatosIniciales();

    return () => {
      cancelado = true;
    };
  }, []);

  const especialistaSeleccionado =
    especialistas.find((e) => e.clave === cita.especialistaClave) || null;

  const convertirHoraAFormatoDB = (hora12h: string) => {
    const [time, modifier] = hora12h.split(" ");
    const [initialHours, minutes] = time.split(":");
    let hours = initialHours;
    if (hours === "12") hours = "00";
    if (modifier === "PM" && hours !== "12") {
      hours = (parseInt(hours, 10) + 12).toString();
    }
    return `${hours.padStart(2, "0")}:${minutes}:00`;
  };

  useEffect(() => {
    if (!cita.fecha || !especialistaSeleccionado) return;
    let cancelado = false;

    const buscarHorasOcupadas = async () => {
      const columna =
        especialistaSeleccionado.tipo === "medico"
          ? "medico_id"
          : "psicologo_id";

      const { data, error } = await supabase
        .from("citas")
        .select("hora_inicio")
        .eq("fecha", cita.fecha)
        .eq(columna, especialistaSeleccionado.id)
        .neq("estado", "cancelled")
        .neq("estado", "Cancelada")
        .neq("estado", "rejected")
        .neq("estado", "rechazado");

      if (cancelado) return;

      if (data && !error) {
        const horasTomadas = data.map((c) => {
          const [horaStr, minutoStr] = String(c.hora_inicio).split(":");
          const h = parseInt(horaStr, 10);
          const ampm = h >= 12 ? "PM" : "AM";
          const h12 = h % 12 || 12;
          return `${h12.toString().padStart(2, "0")}:${minutoStr} ${ampm}`;
        });

        setHorasOcupadas(horasTomadas);
        setCita((prev) =>
          horasTomadas.includes(prev.hora) ? { ...prev, hora: "" } : prev,
        );
      }
    };

    void buscarHorasOcupadas();

    return () => {
      cancelado = true;
    };
  }, [cita.fecha, especialistaSeleccionado]);

  const horasDisponibles = [
    "09:00 AM",
    "10:00 AM",
    "11:30 AM",
    "02:00 PM",
    "03:30 PM",
    "05:00 PM",
    "06:30 PM",
    "08:00 PM",
    "09:00 PM",
    "10:00 PM",
  ];

  const handleConfirmarCita = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!especialistaSeleccionado) return;

    setCargando(true);
    setMensaje({ tipo: "", texto: "" });

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const horaInicioDB = convertirHoraAFormatoDB(cita.hora);

      const payload: Record<string, string> = {
        paciente_correo: pacienteInfo.email,
        paciente_nombre: pacienteInfo.nombre,
        paciente_telefono: pacienteInfo.telefono,
        fecha: cita.fecha,
        hora_inicio: horaInicioDB,
      };

      if (especialistaSeleccionado.tipo === "medico") {
        payload.medico_id = especialistaSeleccionado.id;
      } else {
        payload.psicologo_id = especialistaSeleccionado.id;
      }

      const res = await fetch("/api/citas/agendar", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) throw new Error(data.error);

      setMensaje({
        tipo: "exito",
        texto: "¡Cita reservada y comprobante pendiente generado exitosamente!",
      });

      setTimeout(() => {
        router.push("/dashboard-paciente/pagos");
      }, 2000);
    } catch (error: unknown) {
      const msj = error instanceof Error ? error.message : "Error desconocido";
      setMensaje({ tipo: "error", texto: msj });
      setCita((prev) => ({ ...prev, hora: "" }));
      setPaso(2);
    } finally {
      setCargando(false);
    }
  };

  const medicosLista = especialistas.filter((e) => e.tipo === "medico");
  const psicologosLista = especialistas.filter((e) => e.tipo === "psicologo");
  const horasOcupadasActivas =
    cita.fecha && especialistaSeleccionado ? horasOcupadas : [];

  return (
    <div className="p-6 md:p-10 w-full font-sans animate-in fade-in duration-500 max-w-4xl mx-auto">
      <div className="mb-10">
        <h1 className="text-3xl font-black text-slate-900 mb-2">
          Agendar Nueva Cita
        </h1>
        <p className="text-slate-500">
          Selecciona el especialista, la fecha y el horario que mejor se adapte
          a ti.
        </p>
      </div>

      <div className="flex items-center gap-4 mb-10">
        <div
          className={`flex items-center justify-center w-10 h-10 rounded-full font-bold ${paso >= 1 ? "bg-indigo-600 text-white shadow-md" : "bg-slate-200 text-slate-500"}`}
        >
          1
        </div>
        <div
          className={`flex-1 h-1 rounded-full ${paso >= 2 ? "bg-indigo-600" : "bg-slate-200"}`}
        ></div>
        <div
          className={`flex items-center justify-center w-10 h-10 rounded-full font-bold ${paso >= 2 ? "bg-indigo-600 text-white shadow-md" : "bg-slate-200 text-slate-500"}`}
        >
          2
        </div>
        <div
          className={`flex-1 h-1 rounded-full ${paso >= 3 ? "bg-indigo-600" : "bg-slate-200"}`}
        ></div>
        <div
          className={`flex items-center justify-center w-10 h-10 rounded-full font-bold ${paso >= 3 ? "bg-indigo-600 text-white shadow-md" : "bg-slate-200 text-slate-500"}`}
        >
          3
        </div>
      </div>

      {mensaje.texto && (
        <div
          className={`p-4 rounded-xl mb-8 font-bold flex items-center gap-3 border ${mensaje.tipo === "exito" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-red-50 text-red-700 border-red-200"}`}
        >
          {mensaje.tipo === "exito" ? "🎉" : "⚠️"} {mensaje.texto}
        </div>
      )}

      {paso === 1 && (
        <div className="bg-white border border-slate-200 rounded-3xl p-8 shadow-sm">
          <h2 className="text-xl font-bold text-slate-900 mb-6">
            Detalles de la Consulta
          </h2>
          <div className="space-y-6">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                Especialista
              </label>
              <select
                value={cita.especialistaClave}
                disabled={cargandoLista}
                onChange={(e) =>
                  setCita({
                    ...cita,
                    especialistaClave: e.target.value,
                    hora: "",
                  })
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-700"
              >
                <option value="">
                  {cargandoLista
                    ? "Cargando especialistas..."
                    : "Selecciona un especialista"}
                </option>
                {medicosLista.length > 0 && (
                  <optgroup label="Médicos">
                    {medicosLista.map((doc) => (
                      <option key={doc.clave} value={doc.clave}>
                        Dr./Dra. {doc.nombres} {doc.apellidos} -{" "}
                        {doc.especialidad}
                      </option>
                    ))}
                  </optgroup>
                )}
                {psicologosLista.length > 0 && (
                  <optgroup label="Psicólogos">
                    {psicologosLista.map((doc) => (
                      <option key={doc.clave} value={doc.clave}>
                        Ps. {doc.nombres} {doc.apellidos} - {doc.especialidad}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                Motivo de consulta (Breve)
              </label>
              <textarea
                value={cita.motivo}
                onChange={(e) => setCita({ ...cita, motivo: e.target.value })}
                placeholder="Ej: Control médico general, malestar o ansiedad..."
                rows={3}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-700 resize-none"
              ></textarea>
            </div>
            <button
              onClick={() => setPaso(2)}
              disabled={
                cita.motivo.trim().length < 5 || !cita.especialistaClave
              }
              className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold py-4 rounded-xl transition shadow-md"
            >
              Continuar a Fecha y Hora
            </button>
          </div>
        </div>
      )}

      {paso === 2 && (
        <div className="bg-white border border-slate-200 rounded-3xl p-8 shadow-sm">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold text-slate-900">
              Selecciona el Horario
            </h2>
            <button
              onClick={() => setPaso(1)}
              className="text-sm font-bold text-slate-400 hover:text-indigo-600 transition"
            >
              ← Volver
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                Día de la cita
              </label>
              <input
                type="date"
                value={cita.fecha}
                onChange={(e) =>
                  setCita({ ...cita, fecha: e.target.value, hora: "" })
                }
                min={obtenerFechaHoyEcuador()}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-4 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-bold text-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                Horas Disponibles
              </label>
              <div className="grid grid-cols-2 gap-3">
                {horasDisponibles.map((hora) => {
                  const estaOcupada = horasOcupadasActivas.includes(hora);
                  return (
                    <button
                      key={hora}
                      type="button"
                      onClick={() => setCita({ ...cita, hora })}
                      disabled={estaOcupada}
                      className={`py-3 px-2 rounded-xl font-bold text-sm transition-all border flex flex-col items-center justify-center ${estaOcupada ? "bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-70" : cita.hora === hora ? "bg-indigo-600 border-indigo-600 text-white shadow-md transform scale-105" : "bg-white border-slate-200 text-slate-600 hover:border-indigo-300 hover:bg-indigo-50"}`}
                    >
                      <span>{hora}</span>
                      {estaOcupada && (
                        <span className="text-[10px] font-black text-red-500 uppercase tracking-wider mt-0.5">
                          Ocupado
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="mt-8">
            <button
              onClick={() => setPaso(3)}
              disabled={!cita.fecha || !cita.hora}
              className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold py-4 rounded-xl transition shadow-md"
            >
              Revisar y Confirmar
            </button>
          </div>
        </div>
      )}

      {paso === 3 && (
        <form
          onSubmit={handleConfirmarCita}
          className="bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl text-white relative overflow-hidden"
        >
          <div className="absolute -right-20 -top-20 w-64 h-64 bg-indigo-500 opacity-20 rounded-full blur-3xl"></div>
          <h2 className="text-2xl font-black mb-6 relative z-10">
            Resumen de tu Cita
          </h2>
          <div className="space-y-6 relative z-10 bg-white/10 p-6 rounded-2xl backdrop-blur-md border border-white/10">
            <div className="flex justify-between items-center border-b border-white/10 pb-4">
              <span className="text-slate-400 font-medium">Especialista</span>
              <span className="font-bold text-right pl-4">
                {especialistaSeleccionado
                  ? `${especialistaSeleccionado.tipo === "medico" ? "Dr./Dra." : "Ps."} ${especialistaSeleccionado.nombres} ${especialistaSeleccionado.apellidos}`
                  : "No especificado"}
              </span>
            </div>
            <div className="flex justify-between items-center border-b border-white/10 pb-4">
              <span className="text-slate-400 font-medium">Fecha y Hora</span>
              <span className="font-bold text-indigo-400">
                {cita.fecha} | {cita.hora}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-400 font-medium">
                Costo de Consulta
              </span>
              <span className="font-black text-xl text-emerald-400">
                ${(especialistaSeleccionado?.precio_consulta || 50).toFixed(2)}
              </span>
            </div>
          </div>
          <div className="flex gap-4 mt-8 relative z-10">
            <button
              type="button"
              onClick={() => setPaso(2)}
              className="flex-1 bg-transparent border border-white/20 hover:bg-white/10 font-bold py-4 rounded-xl transition"
            >
              Modificar
            </button>
            <button
              type="submit"
              disabled={cargando}
              className="flex-2 bg-indigo-600 hover:bg-indigo-500 text-white font-black py-4 rounded-xl transition shadow-[0_0_20px_rgba(79,70,229,0.4)] flex justify-center items-center gap-2"
            >
              {cargando ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                "Confirmar Reserva"
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
