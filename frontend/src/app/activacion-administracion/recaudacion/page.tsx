"use client";

import { useState, useEffect, useCallback } from "react";
import Image from "next/image";
import { supabase } from "../../../../lib/supabase";
import { useEquipoAdmin } from "../../../context/EquipoAdminContext";

interface RecaudacionPaciente {
  id: string;
  cita_id: string;
  monto_pagado: number;
  estado_pago: string;
  comprobante_url: string | null;
  creado_el: string;
  citas?: {
    nombre_paciente: string;
    fecha: string;
    hora_inicio: string;
    modalidad: string;
  } | null;
}

const extraerRutaComprobante = (rutaOUrl: string) => {
  const sinQuery = rutaOUrl.trim().split("?")[0];
  const marcador = "/comprobantes_pacientes/";
  const idx = sinQuery.indexOf(marcador);
  if (idx !== -1) {
    return decodeURIComponent(sinQuery.slice(idx + marcador.length)).replace(
      /^\/+/,
      "",
    );
  }
  return sinQuery
    .replace(/^\/?comprobantes_pacientes\//, "")
    .replace(/^\/+/, "");
};

export default function CentroRecaudacionAdministracion() {
  const { titularId, columnaTitular, tipoTitular, nombreTitular } =
    useEquipoAdmin();
  const esMedico = tipoTitular === "medico";

  const [cargando, setCargando] = useState(true);
  const [errorGlobal, setErrorGlobal] = useState<string | null>(null);
  const [recaudaciones, setRecaudaciones] = useState<RecaudacionPaciente[]>([]);
  const [filtro, setFiltro] = useState<
    "pendientes" | "revision" | "aprobado" | "rechazado"
  >("revision");

  const [procesandoPago, setProcesandoPago] = useState(false);
  const [pagoAConfirmar, setPagoAConfirmar] =
    useState<RecaudacionPaciente | null>(null);
  const [visorComprobante, setVisorComprobante] = useState<{
    url: string;
    titulo: string;
    esPdf?: boolean;
  } | null>(null);

  const cargarPagos = useCallback(
    async (estaCancelado?: () => boolean) => {
      if (!titularId || !columnaTitular) return;

      try {
        const { data: pagosDB, error: pagosError } = await supabase
          .from("recaudacion_pacientes")
          .select(
            "id, cita_id, monto_pagado, estado_pago, comprobante_url, creado_el",
          )
          .eq(columnaTitular, titularId)
          .order("creado_el", { ascending: false });

        if (estaCancelado?.()) return;
        if (pagosError) throw new Error(`Error RLS: ${pagosError.message}`);

        setErrorGlobal(null);

        if (!pagosDB || pagosDB.length === 0) {
          setRecaudaciones([]);
          return;
        }

        const idsCitas = Array.from(
          new Set(pagosDB.map((p) => p.cita_id).filter(Boolean)),
        );

        const { data: citasDB } =
          idsCitas.length > 0
            ? await supabase
                .from("citas")
                .select("id, nombre_paciente, fecha, hora_inicio, modalidad")
                .in("id", idsCitas)
            : { data: [] };

        if (estaCancelado?.()) return;

        const recaudacionesCompletas: RecaudacionPaciente[] = pagosDB.map(
          (pago) => {
            const citaAsociada = citasDB?.find((c) => c.id === pago.cita_id);
            return {
              ...pago,
              monto_pagado: Number(pago.monto_pagado || 0),
              citas: citaAsociada
                ? {
                    nombre_paciente:
                      citaAsociada.nombre_paciente || "Paciente Anónimo",
                    fecha: citaAsociada.fecha,
                    hora_inicio: citaAsociada.hora_inicio,
                    modalidad: citaAsociada.modalidad || "Consulta",
                  }
                : null,
            };
          },
        );

        setRecaudaciones(recaudacionesCompletas);
      } catch (err: unknown) {
        if (!estaCancelado?.()) {
          setErrorGlobal(
            err instanceof Error
              ? err.message
              : "Error al cargar la recaudación.",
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
      await cargarPagos(() => cancelado);
    };
    void iniciar();
    return () => {
      cancelado = true;
    };
  }, [cargarPagos]);

  const registrarPagoConfirmado = async (accion: "aprobar" | "rechazar") => {
    if (!pagoAConfirmar) return;
    setProcesandoPago(true);
    setErrorGlobal(null);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const res = await fetch("/api/recaudacion/procesar", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          recaudacion_id: pagoAConfirmar.id,
          cita_id: pagoAConfirmar.cita_id,
          accion,
        }),
      });

      const data = await res.json();
      if (!res.ok)
        throw new Error(data.error || "No se pudo procesar el pago.");

      setPagoAConfirmar(null);
      await cargarPagos();
    } catch (err: unknown) {
      setErrorGlobal(
        err instanceof Error
          ? `Operación denegada: ${err.message}`
          : "Error al procesar el pago.",
      );
    } finally {
      setProcesandoPago(false);
    }
  };

  const verComprobanteSeguro = async (rutaBucket: string, titulo: string) => {
    try {
      const rutaLimpia = extraerRutaComprobante(rutaBucket);
      const { data, error } = await supabase.storage
        .from("comprobantes_pacientes")
        .createSignedUrl(rutaLimpia, 60);

      if (error || !data?.signedUrl) {
        throw new Error(
          error?.message || "No autorizado para ver este recibo.",
        );
      }

      const esPdf = rutaLimpia.toLowerCase().endsWith(".pdf");
      setVisorComprobante({ url: data.signedUrl, titulo, esPdf });
    } catch (error: unknown) {
      setErrorGlobal(
        error instanceof Error ? error.message : "Error de seguridad.",
      );
    }
  };

  const pagosFiltrados = recaudaciones.filter((p) => {
    if (filtro === "pendientes")
      return p.estado_pago === "pending" || p.estado_pago === "requested";
    if (filtro === "revision") return p.estado_pago === "under_review";
    if (filtro === "aprobado") return p.estado_pago === "confirmed";
    if (filtro === "rechazado") return p.estado_pago === "rejected";
    return true;
  });

  const getEstadoBadge = (estado: string) => {
    switch (estado) {
      case "confirmed":
        return (
          <span className="bg-emerald-100 text-emerald-700 px-2.5 py-1 rounded-md font-bold text-xs uppercase">
            Pagado
          </span>
        );
      case "under_review":
        return (
          <span className="bg-amber-100 text-amber-700 px-2.5 py-1 rounded-md font-bold text-xs uppercase inline-flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 bg-amber-500 rounded-full animate-pulse" />
            En revisión
          </span>
        );
      case "pending":
      case "requested":
        return (
          <span className="bg-rose-100 text-rose-700 px-2.5 py-1 rounded-md font-bold text-xs uppercase">
            Por cobrar
          </span>
        );
      case "rejected":
        return (
          <span className="bg-rose-100 text-rose-700 px-2.5 py-1 rounded-md font-bold text-xs uppercase">
            Rechazado
          </span>
        );
      default:
        return (
          <span className="bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md font-bold text-xs uppercase">
            {estado}
          </span>
        );
    }
  };

  const btnAccent = esMedico
    ? "bg-teal-700 hover:bg-teal-800"
    : "bg-indigo-600 hover:bg-indigo-700";

  if (cargando) {
    return (
      <div className="p-10 flex justify-center py-20">
        <div className="w-10 h-10 border-4 border-slate-200 border-t-slate-900 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 md:p-10 w-full font-sans max-w-7xl mx-auto pb-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 border-b border-slate-200 pb-8">
        <div>
          <h1 className="text-3xl md:text-4xl font-black text-slate-900 mb-2 tracking-tight">
            Centro de Recaudación
          </h1>
          <p className="text-slate-500 font-medium text-base max-w-2xl">
            Audita comprobantes y cuentas por cobrar de{" "}
            <span className="font-bold text-slate-700">{nombreTitular}</span>.
          </p>
        </div>

        <div className="flex gap-4 shrink-0 overflow-x-auto pb-2 md:pb-0">
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-center min-w-[120px shadow-sm">
            <p className="text-3xl font-black text-rose-700">
              {
                recaudaciones.filter(
                  (p) =>
                    p.estado_pago === "pending" ||
                    p.estado_pago === "requested",
                ).length
              }
            </p>
            <p className="text-[10px] font-bold text-rose-600 uppercase tracking-wider mt-1">
              Por Cobrar
            </p>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-center min-w-[120px shadow-sm">
            <p className="text-3xl font-black text-amber-600">
              {
                recaudaciones.filter((p) => p.estado_pago === "under_review")
                  .length
              }
            </p>
            <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wider mt-1">
              En Revisión
            </p>
          </div>
          <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 text-center min-w-[120px">
            <p className="text-3xl font-black text-emerald-600">
              $
              {recaudaciones
                .filter((p) => p.estado_pago === "confirmed")
                .reduce((acc, p) => acc + Number(p.monto_pagado), 0)
                .toFixed(2)}
            </p>
            <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider mt-1">
              Recaudado
            </p>
          </div>
        </div>
      </div>

      {errorGlobal && (
        <div className="bg-red-50 text-red-700 p-4 rounded-xl font-bold mb-6 border border-red-200 shadow-sm text-sm">
          {errorGlobal}
        </div>
      )}

      <div className="flex overflow-x-auto gap-2 mb-8 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm w-full md:w-fit">
        <button
          onClick={() => setFiltro("pendientes")}
          className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap flex items-center gap-2 ${filtro === "pendientes" ? "bg-slate-900 text-white shadow-sm" : "text-slate-500 hover:bg-slate-50"}`}
        >
          Por Pagar
        </button>
        <button
          onClick={() => setFiltro("revision")}
          className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap flex items-center gap-2 ${filtro === "revision" ? "bg-amber-500 text-white shadow-sm" : "text-slate-500 hover:bg-amber-50"}`}
        >
          En Revisión
        </button>
        <button
          onClick={() => setFiltro("aprobado")}
          className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap ${filtro === "aprobado" ? "bg-emerald-600 text-white shadow-sm" : "text-slate-500 hover:bg-emerald-50"}`}
        >
          Pagos Confirmados
        </button>
        <button
          onClick={() => setFiltro("rechazado")}
          className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap ${filtro === "rechazado" ? "bg-rose-600 text-white shadow-sm" : "text-slate-500 hover:bg-rose-50"}`}
        >
          Rechazados
        </button>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden min-h-[300px">
        {pagosFiltrados.length === 0 ? (
          <div className="p-16 text-center">
            <h3 className="text-lg font-black text-slate-900 mb-1">
              Bandeja Vacía
            </h3>
            <p className="text-slate-500 text-sm font-medium">
              No hay operaciones en esta categoría.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase">
                    Paciente y Cita
                  </th>
                  <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase">
                    Monto Depositado
                  </th>
                  <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase">
                    Estado
                  </th>
                  <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase text-right">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagosFiltrados.map((pago) => (
                  <tr
                    key={pago.id}
                    className="hover:bg-slate-50/50 transition-colors"
                  >
                    <td className="py-5 px-6">
                      <p className="font-bold text-slate-900">
                        {pago.citas?.nombre_paciente || "Paciente sin nombre"}
                      </p>
                      <p className="text-xs font-medium text-slate-500 mt-0.5">
                        Cita: {pago.citas?.fecha || "—"}
                      </p>
                    </td>
                    <td className="py-5 px-6 font-black text-slate-900 text-lg">
                      ${Number(pago.monto_pagado).toFixed(2)}
                    </td>
                    <td className="py-5 px-6">
                      {getEstadoBadge(pago.estado_pago)}
                    </td>
                    <td className="py-5 px-6 text-right space-x-2">
                      {pago.comprobante_url && (
                        <button
                          onClick={() =>
                            verComprobanteSeguro(
                              pago.comprobante_url!,
                              pago.citas?.nombre_paciente || "Recibo",
                            )
                          }
                          className="bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm"
                        >
                          Ver comprobante
                        </button>
                      )}
                      {pago.estado_pago === "under_review" && (
                        <button
                          onClick={() => setPagoAConfirmar(pago)}
                          className={`${btnAccent} text-white px-4 py-1.5 rounded-lg text-xs font-black shadow-sm`}
                        >
                          Aplicar pago
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {pagoAConfirmar && (
        <div className="fixed inset-0 bg-slate-900/70 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="p-6 bg-slate-900 text-white">
              <h3 className="text-xl font-black">
                Auditoría y Confirmación de Pago
              </h3>
            </div>
            <div className="p-6">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-sm space-y-3">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">Paciente:</span>
                  <span className="font-black text-slate-900">
                    {pagoAConfirmar.citas?.nombre_paciente || "Sin nombre"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">
                    Valor depositado:
                  </span>
                  <span className="font-black text-emerald-600">
                    USD {Number(pagoAConfirmar.monto_pagado).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex gap-3 justify-end">
              <button
                onClick={() => setPagoAConfirmar(null)}
                disabled={procesandoPago}
                className="px-5 py-2.5 text-slate-600 font-bold hover:bg-slate-200 rounded-xl text-sm"
              >
                Cancelar
              </button>
              <button
                onClick={() => registrarPagoConfirmado("rechazar")}
                disabled={procesandoPago}
                className="px-5 py-2.5 bg-rose-100 text-rose-700 font-bold hover:bg-rose-200 rounded-xl text-sm disabled:opacity-50"
              >
                Rechazar Pago
              </button>
              <button
                onClick={() => registrarPagoConfirmado("aprobar")}
                disabled={procesandoPago}
                className={`${btnAccent} text-white px-5 py-2.5 font-black rounded-xl text-sm shadow-md disabled:opacity-50`}
              >
                {procesandoPago ? "Procesando..." : "Aprobar y Confirmar Cita"}
              </button>
            </div>
          </div>
        </div>
      )}

      {visorComprobante && (
        <div
          className="fixed inset-0 bg-slate-900/80 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={() => setVisorComprobante(null)}
        >
          <div className="relative max-w-5xl w-full h-[85vh] flex flex-col items-center">
            <button
              onClick={() => setVisorComprobante(null)}
              className="absolute -top-12 right-0 text-white hover:text-rose-400 font-bold bg-slate-800/70 px-4 py-2 rounded-xl z-10"
            >
              Cerrar Visor ✕
            </button>
            <div
              className="w-full h-full bg-slate-100 rounded-xl shadow-2xl overflow-hidden flex items-center justify-center p-2 border-4 border-white relative"
              onClick={(e) => e.stopPropagation()}
            >
              {visorComprobante.esPdf ? (
                <iframe
                  src={visorComprobante.url}
                  className="w-full h-full rounded-lg border-0"
                  title={visorComprobante.titulo}
                />
              ) : (
                <Image
                  src={visorComprobante.url}
                  alt={visorComprobante.titulo}
                  fill
                  className="object-contain"
                  unoptimized
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
