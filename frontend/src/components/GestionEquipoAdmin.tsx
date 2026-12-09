"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "../../lib/supabase";

interface GestionEquipoAdminProps {
  rol: "medico" | "psicologo";
}

interface InvitacionRow {
  id: string;
  codigo: string;
  correo_invitado: string | null;
  estado: "pendiente" | "usada" | "revocada";
  expira_en: string;
  creado_el: string;
  usada_en: string | null;
}

interface MiembroEquipoRow {
  id: string;
  nombre: string;
  correo: string;
  estado: "activo" | "inactivo";
  created_at: string;
}

const formatearFechaHora = (iso: string | null | undefined) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-EC", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export default function GestionEquipoAdmin({ rol }: GestionEquipoAdminProps) {
  const esMedico = rol === "medico";
  const columnaTitular = esMedico ? "medico_id" : "psicologo_id";

  const [cargando, setCargando] = useState(true);
  const [modoAlta, setModoAlta] = useState<"directo" | "invitacion">("directo");
  const [procesandoForm, setProcesandoForm] = useState(false);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [errorUI, setErrorUI] = useState<string | null>(null);
  const [mensajeOk, setMensajeOk] = useState<string | null>(null);

  const [titularId, setTitularId] = useState<string | null>(null);
  const [ahoraMs, setAhoraMs] = useState<number>(0);

  // Formulario alta directa
  const [formDirecto, setFormDirecto] = useState({
    nombre: "",
    correo: "",
    password: "",
  });

  // Formulario invitación por código
  const [correoInvitado, setCorreoInvitado] = useState("");
  const [codigoReciente, setCodigoReciente] = useState<string | null>(null);
  const [copiado, setCopiado] = useState("");

  const [invitaciones, setInvitaciones] = useState<InvitacionRow[]>([]);
  const [miembros, setMiembros] = useState<MiembroEquipoRow[]>([]);

  const cargarDatos = useCallback(
    async (estaCancelado?: () => boolean) => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (estaCancelado?.()) return;
        if (!session?.user?.id) {
          setErrorUI("No hay una sesión activa.");
          return;
        }

        const uid = session.user.id;
        setTitularId(uid);

        const [resInv, resMiembros] = await Promise.all([
          supabase
            .from("invitaciones_equipo_administrativo")
            .select(
              "id, codigo, correo_invitado, estado, expira_en, creado_el, usada_en",
            )
            .eq(columnaTitular, uid)
            .order("creado_el", { ascending: false })
            .limit(15),
          supabase
            .from("perfil_secretaria")
            .select("id, nombre, correo, estado, created_at")
            .eq(columnaTitular, uid)
            .order("created_at", { ascending: false }),
        ]);

        if (estaCancelado?.()) return;

        if (resInv.error) throw resInv.error;
        if (resMiembros.error) throw resMiembros.error;

        setErrorUI(null);
        setAhoraMs(Date.now());
        setInvitaciones((resInv.data as InvitacionRow[]) || []);
        setMiembros((resMiembros.data as MiembroEquipoRow[]) || []);
      } catch (err: unknown) {
        if (!estaCancelado?.()) {
          setErrorUI(
            err instanceof Error
              ? `Error cargando equipo administrativo: ${err.message}`
              : "No se pudo cargar la información del equipo.",
          );
        }
      } finally {
        if (!estaCancelado?.()) setCargando(false);
      }
    },
    [columnaTitular],
  );

  useEffect(() => {
    let cancelado = false;
    const iniciar = async () => {
      await cargarDatos(() => cancelado);
    };
    void iniciar();
    return () => {
      cancelado = true;
    };
  }, [cargarDatos]);

  const copiarTexto = (texto: string, id: string) => {
    navigator.clipboard.writeText(texto);
    setCopiado(id);
    setTimeout(() => setCopiado(""), 2500);
  };

  const crearCuentaDirecta = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcesandoForm(true);
    setErrorUI(null);
    setMensajeOk(null);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) throw new Error("No hay sesión activa.");

      const respuesta = await fetch("/api/equipo/crear-secretaria", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          nombre: formDirecto.nombre,
          email: formDirecto.correo,
          password: formDirecto.password,
        }),
      });

      const resultado = await respuesta.json();
      if (!respuesta.ok) {
        throw new Error(resultado.error || "Error al crear la cuenta.");
      }

      setMensajeOk(
        `Cuenta de Equipo Administrativo creada para ${formDirecto.nombre}. Ya puede ingresar por Acceso Administrativo.`,
      );
      setFormDirecto({ nombre: "", correo: "", password: "" });
      await cargarDatos();
    } catch (err: unknown) {
      setErrorUI(
        err instanceof Error ? err.message : "No se pudo crear la cuenta.",
      );
    } finally {
      setProcesandoForm(false);
    }
  };

  const generarInvitacion = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcesandoForm(true);
    setErrorUI(null);
    setMensajeOk(null);

    try {
      const correoLimpio = correoInvitado.trim().toLowerCase();

      const { data, error } = await supabase.rpc(
        "generar_invitacion_equipo_administrativo",
        {
          p_correo_invitado: correoLimpio || null,
        },
      );

      if (error) throw error;

      const fila = Array.isArray(data) ? data[0] : data;
      const nuevoCodigo = fila?.codigo as string | undefined;

      if (nuevoCodigo) {
        setCodigoReciente(nuevoCodigo);
        setMensajeOk(
          `Código ${nuevoCodigo} generado. Vigente por 48 horas para un solo uso.`,
        );
      }

      setCorreoInvitado("");
      await cargarDatos();
    } catch (err: unknown) {
      setErrorUI(
        err instanceof Error
          ? err.message
          : "No se pudo generar el código de invitación.",
      );
    } finally {
      setProcesandoForm(false);
    }
  };

  const revocarInvitacion = async (inv: InvitacionRow) => {
    if (!titularId) return;
    if (!confirm(`¿Revocar el código ${inv.codigo}? Ya no podrá utilizarse.`))
      return;

    setProcesandoId(inv.id);
    setErrorUI(null);
    setMensajeOk(null);

    try {
      const { error } = await supabase
        .from("invitaciones_equipo_administrativo")
        .update({ estado: "revocada" })
        .eq("id", inv.id)
        .eq(columnaTitular, titularId);

      if (error) throw error;
      setMensajeOk(`Invitación ${inv.codigo} revocada.`);
      await cargarDatos();
    } catch (err: unknown) {
      setErrorUI(
        err instanceof Error ? err.message : "No se pudo revocar el código.",
      );
    } finally {
      setProcesandoId(null);
    }
  };

  const cambiarEstadoMiembro = async (miembro: MiembroEquipoRow) => {
    if (!titularId) return;
    const nuevoEstado: "activo" | "inactivo" =
      miembro.estado === "activo" ? "inactivo" : "activo";

    const textoConfirm =
      nuevoEstado === "inactivo"
        ? `¿Desactivar a ${miembro.nombre}? Perderá acceso inmediato a tus citas, pacientes, recaudación y facturación.`
        : `¿Reactivar el acceso de ${miembro.nombre} a tu consultorio?`;

    if (!confirm(textoConfirm)) return;

    setProcesandoId(miembro.id);
    setErrorUI(null);
    setMensajeOk(null);

    try {
      const { error } = await supabase
        .from("perfil_secretaria")
        .update({ estado: nuevoEstado })
        .eq("id", miembro.id)
        .eq(columnaTitular, titularId);

      if (error) throw error;

      setMensajeOk(
        `${miembro.nombre} ahora está ${nuevoEstado === "activo" ? "ACTIVO" : "INACTIVO"}.`,
      );
      await cargarDatos();
    } catch (err: unknown) {
      setErrorUI(
        err instanceof Error
          ? err.message
          : "No se pudo cambiar el estado del miembro.",
      );
    } finally {
      setProcesandoId(null);
    }
  };

  const btnAccent = esMedico
    ? "bg-teal-700 hover:bg-teal-800"
    : "bg-indigo-600 hover:bg-indigo-700";

  const tabActivo = esMedico
    ? "bg-teal-700 text-white shadow-sm"
    : "bg-indigo-600 text-white shadow-sm";

  const urlActivacion =
    typeof window !== "undefined"
      ? `${window.location.origin}/login-personal?activacion=1`
      : "/login-personal?activacion=1";

  if (cargando) {
    return (
      <div className="p-10 flex justify-center min-h-[50vh] items-center">
        <div className="w-9 h-9 border-4 border-slate-200 border-t-slate-900 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto p-6 md:p-8 font-sans space-y-8 pb-20">
      <div>
        <h1 className="text-3xl font-black text-slate-900 tracking-tight">
          Equipo Administrativo
        </h1>
        <p className="text-slate-500 mt-1 text-sm md:text-base">
          Crea cuentas o genera códigos temporales para tu personal
          administrativo. Cada miembro accede exclusivamente a tu consultorio.
        </p>
      </div>

      {errorUI && (
        <div className="bg-red-50 text-red-700 p-4 rounded-2xl border border-red-200 text-sm font-bold">
          {errorUI}
        </div>
      )}

      {mensajeOk && (
        <div className="bg-emerald-50 text-emerald-800 p-4 rounded-2xl border border-emerald-200 text-sm font-bold">
          {mensajeOk}
        </div>
      )}

      {/* Bloque de alta: Creación directa o Invitación por código */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-lg font-black text-slate-900">
              Añadir Miembro al Equipo Administrativo
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Elige crear una cuenta nueva directa o enviar un código temporal
              de 48 horas si ya tiene cuenta.
            </p>
          </div>
          <div className="bg-slate-100 p-1 rounded-xl flex gap-1">
            <button
              type="button"
              onClick={() => {
                setModoAlta("directo");
                setErrorUI(null);
              }}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                modoAlta === "directo"
                  ? tabActivo
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Crear Cuenta Nueva
            </button>
            <button
              type="button"
              onClick={() => {
                setModoAlta("invitacion");
                setErrorUI(null);
              }}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                modoAlta === "invitacion"
                  ? tabActivo
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Código de Invitación (48h)
            </button>
          </div>
        </div>

        {modoAlta === "directo" ? (
          <form
            onSubmit={crearCuentaDirecta}
            className="grid grid-cols-1 md:grid-cols-3 gap-4"
          >
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Nombre Completo
              </label>
              <input
                type="text"
                required
                value={formDirecto.nombre}
                onChange={(e) =>
                  setFormDirecto({ ...formDirecto, nombre: e.target.value })
                }
                placeholder="Ej. María López"
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Correo Electrónico
              </label>
              <input
                type="email"
                required
                value={formDirecto.correo}
                onChange={(e) =>
                  setFormDirecto({ ...formDirecto, correo: e.target.value })
                }
                placeholder="admin@consultorio.com"
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Contraseña Temporal
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={formDirecto.password}
                onChange={(e) =>
                  setFormDirecto({ ...formDirecto, password: e.target.value })
                }
                placeholder="Mínimo 6 caracteres"
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="md:col-span-3 flex justify-end pt-2">
              <button
                type="submit"
                disabled={procesandoForm}
                className={`${btnAccent} text-white font-bold px-6 py-3 rounded-xl text-sm shadow-sm transition-colors disabled:opacity-50`}
              >
                {procesandoForm
                  ? "Creando cuenta..."
                  : "Crear y Vincular Cuenta"}
              </button>
            </div>
          </form>
        ) : (
          <div>
            <form
              onSubmit={generarInvitacion}
              className="flex flex-col sm:flex-row gap-3"
            >
              <input
                type="email"
                value={correoInvitado}
                onChange={(e) => setCorreoInvitado(e.target.value)}
                placeholder="Correo del invitado (opcional, recomendado para restringir uso)"
                className="flex-1 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={procesandoForm}
                className={`${btnAccent} text-white font-bold px-6 py-3 rounded-xl text-sm shadow-sm transition-colors disabled:opacity-50 shrink-0`}
              >
                {procesandoForm ? "Generando..." : "Generar Código"}
              </button>
            </form>

            {codigoReciente && (
              <div className="mt-6 bg-slate-50 border border-slate-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Nuevo código generado
                  </p>
                  <p className="font-mono text-2xl font-black text-slate-900 tracking-wider mt-0.5">
                    {codigoReciente}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Comparte este código junto con el enlace de activación.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => copiarTexto(codigoReciente, "codigo")}
                    className="bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 font-bold text-xs px-4 py-2.5 rounded-xl shadow-sm"
                  >
                    {copiado === "codigo"
                      ? "Código copiado ✓"
                      : "Copiar código"}
                  </button>
                  <button
                    type="button"
                    onClick={() => copiarTexto(urlActivacion, "enlace")}
                    className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-sm"
                  >
                    {copiado === "enlace"
                      ? "Enlace copiado ✓"
                      : "Copiar enlace de activación"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Miembros vinculados */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
          <h2 className="text-sm font-black uppercase tracking-wider text-slate-700">
            Personal Vinculado ({miembros.length})
          </h2>
        </div>

        {miembros.length === 0 ? (
          <div className="p-10 text-center text-slate-500 text-sm font-medium">
            Aún no tienes personal administrativo vinculado a tu consultorio.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-white border-b border-slate-100 text-[11px] uppercase text-slate-400 font-black">
                  <th className="py-3.5 px-6">Nombre</th>
                  <th className="py-3.5 px-6">Correo</th>
                  <th className="py-3.5 px-6">Estado</th>
                  <th className="py-3.5 px-6 text-right">Control de Acceso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {miembros.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/60">
                    <td className="py-4 px-6 font-bold text-slate-900">
                      {m.nombre}
                    </td>
                    <td className="py-4 px-6 text-slate-600">{m.correo}</td>
                    <td className="py-4 px-6">
                      <span
                        className={`text-[11px] font-black uppercase px-2.5 py-1 rounded-full ${
                          m.estado === "activo"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {m.estado}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => cambiarEstadoMiembro(m)}
                        disabled={procesandoId === m.id}
                        className={`text-xs font-bold px-3.5 py-1.5 rounded-lg border transition-colors disabled:opacity-50 ${
                          m.estado === "activo"
                            ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                        }`}
                      >
                        {procesandoId === m.id
                          ? "Procesando..."
                          : m.estado === "activo"
                            ? "Desactivar acceso"
                            : "Reactivar acceso"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Historial de invitaciones */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50">
          <h2 className="text-sm font-black uppercase tracking-wider text-slate-700">
            Invitaciones Recientes
          </h2>
        </div>

        {invitaciones.length === 0 ? (
          <div className="p-10 text-center text-slate-500 text-sm font-medium">
            No has generado invitaciones por código todavía.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-white border-b border-slate-100 text-[11px] uppercase text-slate-400 font-black">
                  <th className="py-3.5 px-6">Código</th>
                  <th className="py-3.5 px-6">Correo asignado</th>
                  <th className="py-3.5 px-6">Vencimiento</th>
                  <th className="py-3.5 px-6">Estado</th>
                  <th className="py-3.5 px-6 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invitaciones.map((inv) => {
                  const expirada =
                    inv.estado === "pendiente" &&
                    ahoraMs > 0 &&
                    new Date(inv.expira_en).getTime() < ahoraMs;
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/60">
                      <td className="py-4 px-6 font-mono font-black text-slate-900 text-xs">
                        {inv.codigo}
                      </td>
                      <td className="py-4 px-6 text-slate-600 text-xs">
                        {inv.correo_invitado || "Cualquier correo"}
                      </td>
                      <td className="py-4 px-6 text-slate-500 text-xs">
                        {formatearFechaHora(inv.expira_en)}
                      </td>
                      <td className="py-4 px-6">
                        <span
                          className={`text-[11px] font-black uppercase px-2.5 py-1 rounded-full ${
                            expirada
                              ? "bg-slate-200 text-slate-600"
                              : inv.estado === "pendiente"
                                ? "bg-amber-100 text-amber-800"
                                : inv.estado === "usada"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {expirada ? "Expirada" : inv.estado}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-right space-x-2">
                        {inv.estado === "pendiente" && !expirada && (
                          <>
                            <button
                              type="button"
                              onClick={() => copiarTexto(inv.codigo, inv.id)}
                              className="text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 px-3 py-1.5 rounded-lg"
                            >
                              {copiado === inv.id ? "Copiado ✓" : "Copiar"}
                            </button>
                            <button
                              type="button"
                              onClick={() => revocarInvitacion(inv)}
                              disabled={procesandoId === inv.id}
                              className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 px-3 py-1.5 rounded-lg disabled:opacity-50"
                            >
                              Revocar
                            </button>
                          </>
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
