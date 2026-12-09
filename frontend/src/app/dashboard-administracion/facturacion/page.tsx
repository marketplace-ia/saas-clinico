"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "../../../../lib/supabase";
import { useEquipoAdmin } from "../../../context/EquipoAdminContext";

type EstadoSRI =
  | "pendiente_emision"
  | "en_proceso"
  | "autorizada"
  | "rechazada"
  | "anulada";

interface FacturaOperacion {
  recaudacion_id: string;
  cita_id: string;
  pago_tabla_id: string | null;
  paciente_nombre: string;
  monto: number;
  fecha_pago: string;
  factura_id?: string;
  secuencial_tributario?: string | null;
  estado_sri: EstadoSRI;
  xml_url?: string | null;
  ride_url?: string | null;
}

export default function CentroFacturacionAdministracion() {
  const { titularId, columnaTitular, tipoTitular, nombreTitular } =
    useEquipoAdmin();
  const esMedico = tipoTitular === "medico";

  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [operaciones, setOperaciones] = useState<FacturaOperacion[]>([]);
  const [filtro, setFiltro] = useState<
    "pendientes" | "autorizadas" | "proceso_rechazadas"
  >("pendientes");
  const [procesando, setProcesando] = useState<string | null>(null);

  const cargarOperaciones = useCallback(
    async (estaCancelado?: () => boolean) => {
      if (!titularId || !columnaTitular) return;

      try {
        const [
          { data: recDB, error: recError },
          { data: facturasDB, error: facError },
        ] = await Promise.all([
          supabase
            .from("recaudacion_pacientes")
            .select("id, cita_id, monto_pagado, creado_el")
            .eq(columnaTitular, titularId)
            .eq("estado_pago", "confirmed")
            .order("creado_el", { ascending: false }),
          supabase
            .from("facturas_electronicas")
            .select(
              "id, pago_id, secuencial_tributario, estado_sri, xml_url, ride_url",
            )
            .eq(columnaTitular, titularId),
        ]);

        if (estaCancelado?.()) return;
        if (recError)
          throw new Error(`Error cargando pagos: ${recError.message}`);
        if (facError)
          throw new Error(
            `No se pudo cargar el historial de facturación: ${facError.message}`,
          );

        setError(null);

        if (!recDB || recDB.length === 0) {
          setOperaciones([]);
          return;
        }

        const idsCitas = Array.from(
          new Set(recDB.map((p) => p.cita_id).filter(Boolean)),
        );

        const [{ data: citasDB }, { data: pagosTablaDB }] =
          idsCitas.length > 0
            ? await Promise.all([
                supabase
                  .from("citas")
                  .select("id, nombre_paciente")
                  .in("id", idsCitas),
                supabase
                  .from("pagos")
                  .select("id, entidad_id")
                  .eq("entidad_tipo", "cita")
                  .in("entidad_id", idsCitas),
              ])
            : [{ data: [] }, { data: [] }];

        if (estaCancelado?.()) return;

        const opsEnriquecidas: FacturaOperacion[] = recDB.map((rec) => {
          const citaAsociada = citasDB?.find((c) => c.id === rec.cita_id);
          const pagoAsociado = pagosTablaDB?.find(
            (pg) => pg.entidad_id === rec.cita_id,
          );
          const facturaAsociada = facturasDB?.find(
            (f) =>
              (pagoAsociado && f.pago_id === pagoAsociado.id) ||
              f.pago_id === rec.id,
          );

          return {
            recaudacion_id: rec.id,
            cita_id: rec.cita_id,
            pago_tabla_id: pagoAsociado?.id || null,
            paciente_nombre:
              citaAsociada?.nombre_paciente || "Paciente Desconocido",
            monto: Number(rec.monto_pagado || 0),
            fecha_pago: rec.creado_el,
            factura_id: facturaAsociada?.id,
            secuencial_tributario: facturaAsociada?.secuencial_tributario,
            estado_sri:
              (facturaAsociada?.estado_sri as EstadoSRI) || "pendiente_emision",
            xml_url: facturaAsociada?.xml_url,
            ride_url: facturaAsociada?.ride_url,
          };
        });

        setOperaciones(opsEnriquecidas);
      } catch (err: unknown) {
        if (!estaCancelado?.()) {
          setError(err instanceof Error ? err.message : "Error desconocido");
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
      await cargarOperaciones(() => cancelado);
    };
    void iniciar();
    return () => {
      cancelado = true;
    };
  }, [cargarOperaciones]);

  const emitirFactura = async (op: FacturaOperacion) => {
    if (
      !confirm(
        `¿Emitir factura electrónica para ${op.paciente_nombre} por $${op.monto.toFixed(2)}?`,
      )
    ) {
      return;
    }

    setProcesando(op.recaudacion_id);
    setError(null);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) throw new Error("Sin sesión activa");

      const respuesta = await fetch("/api/billing/emitir", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          pago_id: op.pago_tabla_id,
          recaudacion_id: op.recaudacion_id,
          cita_id: op.cita_id,
        }),
      });

      const resultado = await respuesta.json();
      if (!respuesta.ok) {
        throw new Error(
          resultado.error || "Fallo en la comunicación con el servidor SRI",
        );
      }

      await cargarOperaciones();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? `Operación denegada: ${err.message}`
          : "Error al procesar la facturación.",
      );
    } finally {
      setProcesando(null);
    }
  };

  const abrirDocumento = (url: string | null | undefined, nombre: string) => {
    if (!url) {
      setError(`El archivo ${nombre} todavía no está disponible en el SRI.`);
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const operacionesFiltradas = operaciones.filter((op) => {
    if (filtro === "pendientes") return op.estado_sri === "pendiente_emision";
    if (filtro === "autorizadas") return op.estado_sri === "autorizada";
    if (filtro === "proceso_rechazadas")
      return ["en_proceso", "rechazada", "anulada"].includes(op.estado_sri);
    return true;
  });

  const getEstadoBadge = (estado: string) => {
    switch (estado) {
      case "autorizada":
        return (
          <span className="bg-emerald-100 text-emerald-700 px-2.5 py-1 rounded-md font-bold text-xs uppercase">
            Autorizada SRI
          </span>
        );
      case "en_proceso":
        return (
          <span className="bg-blue-100 text-blue-700 px-2.5 py-1 rounded-md font-bold text-xs uppercase inline-flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-pulse" />
            En proceso
          </span>
        );
      case "pendiente_emision":
        return (
          <span className="bg-amber-100 text-amber-700 px-2.5 py-1 rounded-md font-bold text-xs uppercase">
            Pendiente de emisión
          </span>
        );
      case "rechazada":
        return (
          <span className="bg-rose-100 text-rose-700 px-2.5 py-1 rounded-md font-bold text-xs uppercase">
            Rechazada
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
            Centro de Facturación SRI
          </h1>
          <p className="text-slate-500 font-medium text-base max-w-2xl">
            Emisión y consulta de comprobantes electrónicos para{" "}
            <span className="font-bold text-slate-700">{nombreTitular}</span>.
          </p>
        </div>

        <div className="flex gap-4 shrink-0 overflow-x-auto pb-2 md:pb-0">
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-center min-w-[120px] shadow-sm">
            <p className="text-3xl font-black text-amber-600">
              {
                operaciones.filter((o) => o.estado_sri === "pendiente_emision")
                  .length
              }
            </p>
            <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wider mt-1">
              Por Emitir
            </p>
          </div>
          <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 text-center min-w-[120px]">
            <p className="text-3xl font-black text-emerald-600">
              {operaciones.filter((o) => o.estado_sri === "autorizada").length}
            </p>
            <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider mt-1">
              Autorizadas
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 text-red-700 p-4 rounded-xl font-bold mb-6 border border-red-200 shadow-sm text-sm">
          {error}
        </div>
      )}

      <div className="flex overflow-x-auto gap-2 mb-8 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm w-full md:w-fit">
        <button
          onClick={() => setFiltro("pendientes")}
          className={`px-6 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap ${filtro === "pendientes" ? "bg-amber-500 text-white shadow-sm" : "text-slate-500 hover:bg-amber-50"}`}
        >
          Pendientes de Emisión
        </button>
        <button
          onClick={() => setFiltro("proceso_rechazadas")}
          className={`px-6 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap ${filtro === "proceso_rechazadas" ? "bg-blue-600 text-white shadow-sm" : "text-slate-500 hover:bg-blue-50"}`}
        >
          En Proceso / Novedades
        </button>
        <button
          onClick={() => setFiltro("autorizadas")}
          className={`px-6 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap ${filtro === "autorizadas" ? "bg-emerald-600 text-white shadow-sm" : "text-slate-500 hover:bg-emerald-50"}`}
        >
          Autorizadas SRI
        </button>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden min-h-[300px]">
        {operacionesFiltradas.length === 0 ? (
          <div className="p-16 text-center">
            <h3 className="text-lg font-black text-slate-900 mb-1">
              Bandeja Vacía
            </h3>
            <p className="text-slate-500 text-sm font-medium">
              No hay documentos en esta categoría.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase tracking-wider">
                    Detalle del Servicio
                  </th>
                  <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase tracking-wider">
                    Monto Depositado
                  </th>
                  <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase tracking-wider">
                    Estado SRI
                  </th>
                  <th className="py-4 px-6 text-xs font-black text-slate-400 uppercase tracking-wider text-right">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {operacionesFiltradas.map((op) => (
                  <tr
                    key={op.recaudacion_id}
                    className="hover:bg-slate-50/50 transition-colors"
                  >
                    <td className="py-5 px-6">
                      <p className="font-bold text-slate-900">
                        {op.paciente_nombre}
                      </p>
                      <p className="text-xs font-medium text-slate-500">
                        Confirmado:{" "}
                        {new Date(op.fecha_pago).toLocaleDateString("es-EC")}
                      </p>
                    </td>
                    <td className="py-5 px-6 font-black text-slate-900 text-lg">
                      ${Number(op.monto).toFixed(2)}
                    </td>
                    <td className="py-5 px-6 space-y-1">
                      {getEstadoBadge(op.estado_sri)}
                      {op.secuencial_tributario && (
                        <p className="text-xs font-mono font-bold text-slate-600 mt-1">
                          {op.secuencial_tributario}
                        </p>
                      )}
                    </td>
                    <td className="py-5 px-6 text-right">
                      {op.estado_sri === "pendiente_emision" && (
                        <button
                          onClick={() => emitirFactura(op)}
                          disabled={procesando === op.recaudacion_id}
                          className={`${btnAccent} text-white px-4 py-2 rounded-xl text-xs font-black transition-colors shadow-sm disabled:opacity-50`}
                        >
                          {procesando === op.recaudacion_id
                            ? "Enviando al SRI..."
                            : "Emitir factura"}
                        </button>
                      )}
                      {op.estado_sri === "autorizada" && (
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => abrirDocumento(op.ride_url, "RIDE")}
                            className="bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors shadow-sm"
                          >
                            Ver RIDE
                          </button>
                          <button
                            onClick={() => abrirDocumento(op.xml_url, "XML")}
                            className="bg-indigo-50 border border-indigo-100 text-indigo-700 hover:bg-indigo-100 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors shadow-sm"
                          >
                            XML
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
