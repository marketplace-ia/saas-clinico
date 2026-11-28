import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Switch,
  Modal,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  RefreshControl,
  Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as Clipboard from "expo-clipboard";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";
type TabFacturacion = "config" | "comprobantes";
type AmbienteSRI = "testing" | "produccion";

interface EmisorSnapshot {
  ruc?: string;
  razon_social?: string;
  nombre_comercial?: string;
  direccion_matriz?: string;
  obligado_contabilidad?: boolean;
}

interface ReceptorSnapshot {
  nombre?: string;
  identificacion?: string;
  correo?: string;
  direccion?: string;
}

interface DetalleFacturaItem {
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
}

interface FacturaRow {
  id: string;
  pago_id: string;
  referencia_interna: string;
  secuencial_tributario?: string | null;
  clave_acceso?: string | null;
  estado_sri?: string | null;
  datos_emisor_snapshot?: EmisorSnapshot | null;
  datos_receptor_snapshot?: ReceptorSnapshot | null;
  detalles_snapshot?: DetalleFacturaItem[] | null;
  xml_url?: string | null;
  ride_url?: string | null;
  fecha_emision?: string | null;
  fecha_creacion?: string | null;
}

interface PagoDisponible {
  id: string;
  referencia_unica?: string | null;
  monto?: number | null;
  metodo_pago?: string | null;
  fecha_creacion?: string | null;
}

interface FacturacionSRIScreenProps {
  route: {
    params?: {
      session?: Session | null;
      userRole?: RolUsuario | null;
    };
  };
  navigation: {
    goBack: () => void;
  };
}

function formatDateLocal(date: Date): string {
  const anio = date.getFullYear();
  const mes = String(date.getMonth() + 1).padStart(2, "0");
  const dia = String(date.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function formatearFechaCorta(fechaStr?: string | null): string {
  if (!fechaStr) return "Sin fecha";
  const d = new Date(fechaStr);
  if (Number.isNaN(d.getTime())) return fechaStr;
  return d.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function obtenerBadgeSRI(estado?: string | null): {
  bg: string;
  text: string;
  label: string;
} {
  const e = (estado || "pendiente").toLowerCase();
  if (e === "autorizada" || e === "autorizado" || e === "emitida") {
    return { bg: "#dcfce7", text: "#166534", label: "Autorizada" };
  }
  if (e === "rechazada" || e === "error" || e === "anulada") {
    return { bg: "#fee2e2", text: "#991b1b", label: e.toUpperCase() };
  }
  if (e === "en_proceso" || e === "procesando") {
    return { bg: "#dbeafe", text: "#1d4ed8", label: "En proceso" };
  }
  return { bg: "#fef3c7", text: "#92400e", label: "Pendiente SRI" };
}

function normalizarCodigo3(valor: string): string {
  const digitos = valor.replace(/\D/g, "").slice(0, 3);
  return digitos.padStart(3, "0");
}

export default function FacturacionSRIScreen({
  route,
  navigation,
}: FacturacionSRIScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const isMedico = userRole === "medico";
  const accentColor = isMedico ? "#0d9488" : "#4f46e5";
  const softBgColor = isMedico ? "#ccfbf1" : "#e0e7ff";

  const isFocused = useIsFocused();

  const [userId, setUserId] = useState<string | null>(
    sessionParam?.user?.id ?? null,
  );
  const [activeTab, setActiveTab] = useState<TabFacturacion>("config");
  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [guardando, setGuardando] = useState(false);

  // Perfil Tributario
  const [ruc, setRuc] = useState("");
  const [razonSocial, setRazonSocial] = useState("");
  const [nombreComercial, setNombreComercial] = useState("");
  const [direccionMatriz, setDireccionMatriz] = useState("");
  const [obligadoContabilidad, setObligadoContabilidad] = useState(false);

  // Configuración SRI
  const [establecimiento, setEstablecimiento] = useState("001");
  const [puntoEmision, setPuntoEmision] = useState("001");
  const [ambiente, setAmbiente] = useState<AmbienteSRI>("testing");
  const [proveedorNombre, setProveedorNombre] = useState(
    "Factuplan (Candidato)",
  );
  const [estadoFirma, setEstadoFirma] = useState("pendiente");
  const [estadoConexion, setEstadoConexion] = useState("desconectado");
  const [fechaCaducidadFirma, setFechaCaducidadFirma] = useState<Date | null>(
    null,
  );
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Comprobantes y pagos disponibles
  const [facturas, setFacturas] = useState<FacturaRow[]>([]);
  const [pagosDisponibles, setPagosDisponibles] = useState<PagoDisponible[]>(
    [],
  );
  const [busquedaFactura, setBusquedaFactura] = useState("");
  const [generandoRideId, setGenerandoRideId] = useState<string | null>(null);

  // Modal emitir comprobante
  const [modalEmitir, setModalEmitir] = useState(false);
  const [emitiendo, setEmitiendo] = useState(false);
  const [pagoSeleccionado, setPagoSeleccionado] =
    useState<PagoDisponible | null>(null);
  const [receptorNombre, setReceptorNombre] = useState("CONSUMIDOR FINAL");
  const [receptorId, setReceptorId] = useState("9999999999999");
  const [receptorCorreo, setReceptorCorreo] = useState("");
  const [receptorDireccion, setReceptorDireccion] = useState("Ecuador");
  const [conceptoServicio, setConceptoServicio] = useState(
    isMedico ? "Consulta Médica Profesional" : "Sesión de Psicología Clínica",
  );
  const [montoServicio, setMontoServicio] = useState("");

  const cargarTodo = useCallback(async () => {
    try {
      let currentSession = sessionParam;
      if (!currentSession?.user?.id) {
        const { data } = await supabase.auth.getSession();
        currentSession = data.session;
      }

      if (!currentSession?.user?.id) {
        setCargando(false);
        setRefreshing(false);
        return;
      }

      const uid = currentSession.user.id;
      setUserId(uid);

      const [resTrib, resConf, resFact, resPagos] = isMedico
        ? await Promise.all([
            supabase
              .from("perfil_tributario_medico")
              .select("*")
              .eq("medico_id", uid)
              .maybeSingle(),
            supabase
              .from("configuracion_facturacion_medico")
              .select("*")
              .eq("medico_id", uid)
              .maybeSingle(),
            supabase
              .from("facturas_electronicas")
              .select("*")
              .eq("medico_id", uid)
              .order("fecha_creacion", { ascending: false })
              .limit(40),
            supabase
              .from("pagos")
              .select(
                "id, referencia_unica, monto, metodo_pago, fecha_creacion",
              )
              .eq("medico_id", uid)
              .order("fecha_creacion", { ascending: false })
              .limit(30),
          ])
        : await Promise.all([
            supabase
              .from("perfil_tributario_psicologo")
              .select("*")
              .eq("psicologo_id", uid)
              .maybeSingle(),
            supabase
              .from("configuracion_facturacion_psicologo")
              .select("*")
              .eq("psicologo_id", uid)
              .maybeSingle(),
            supabase
              .from("facturas_electronicas")
              .select("*")
              .eq("psicologo_id", uid)
              .order("fecha_creacion", { ascending: false })
              .limit(40),
            supabase
              .from("pagos")
              .select(
                "id, referencia_unica, monto, metodo_pago, fecha_creacion",
              )
              .eq("psicologo_id", uid)
              .order("fecha_creacion", { ascending: false })
              .limit(30),
          ]);

      if (!resTrib.error && resTrib.data) {
        const t = resTrib.data as Record<string, unknown>;
        setRuc(String(t.ruc || ""));
        setRazonSocial(String(t.razon_social || ""));
        setNombreComercial(String(t.nombre_comercial || ""));
        setDireccionMatriz(String(t.direccion_matriz || ""));
        setObligadoContabilidad(Boolean(t.obligado_contabilidad));
      }

      if (!resConf.error && resConf.data) {
        const c = resConf.data as Record<string, unknown>;
        setEstablecimiento(String(c.establecimiento || "001"));
        setPuntoEmision(String(c.punto_emision || "001"));
        setAmbiente(
          String(c.ambiente || "testing").toLowerCase() === "produccion"
            ? "produccion"
            : "testing",
        );
        setProveedorNombre(
          String(c.proveedor_nombre || "Factuplan (Candidato)"),
        );
        setEstadoFirma(String(c.estado_firma || "pendiente"));
        setEstadoConexion(String(c.estado_conexion || "desconectado"));
        if (c.fecha_caducidad_firma) {
          const parsed = new Date(
            `${String(c.fecha_caducidad_firma)}T12:00:00`,
          );
          if (!Number.isNaN(parsed.getTime())) {
            setFechaCaducidadFirma(parsed);
          }
        } else {
          setFechaCaducidadFirma(null);
        }
      }

      const listaFacturas = (
        !resFact.error && resFact.data ? (resFact.data as FacturaRow[]) : []
      ) as FacturaRow[];
      setFacturas(listaFacturas);

      if (!resPagos.error && resPagos.data) {
        const pagosFacturados = new Set(listaFacturas.map((f) => f.pago_id));
        const sinFacturar = (resPagos.data as PagoDisponible[]).filter(
          (p) => !pagosFacturados.has(p.id),
        );
        setPagosDisponibles(sinFacturar);
      }
    } catch (error) {
      console.error("Error cargando facturación SRI:", error);
    } finally {
      setCargando(false);
      setRefreshing(false);
    }
  }, [sessionParam, isMedico]);

  useEffect(() => {
    if (isFocused) {
      cargarTodo();
    }
  }, [isFocused, cargarTodo]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarTodo();
  };

  const guardarConfiguracionSRI = async () => {
    if (!userId) {
      Alert.alert("Sesión no disponible", "Vuelve a iniciar sesión.");
      return;
    }

    const rucLimpio = ruc.replace(/\D/g, "");
    if (rucLimpio.length !== 13) {
      Alert.alert(
        "RUC inválido",
        "El RUC ecuatoriano debe tener exactamente 13 dígitos.",
      );
      return;
    }

    if (!razonSocial.trim() || !direccionMatriz.trim()) {
      Alert.alert(
        "Campos obligatorios",
        "Completa la Razón Social y la Dirección Matriz.",
      );
      return;
    }

    setGuardando(true);
    try {
      const ahoraIso = new Date().toISOString();
      const estabNorm = normalizarCodigo3(establecimiento || "001");
      const puntoNorm = normalizarCodigo3(puntoEmision || "001");
      const caducidadStr = fechaCaducidadFirma
        ? formatDateLocal(fechaCaducidadFirma)
        : null;

      if (isMedico) {
        const { error: errTrib } = await supabase
          .from("perfil_tributario_medico")
          .upsert(
            {
              medico_id: userId,
              ruc: rucLimpio,
              razon_social: razonSocial.trim().toUpperCase(),
              nombre_comercial: nombreComercial.trim() || null,
              direccion_matriz: direccionMatriz.trim(),
              obligado_contabilidad: obligadoContabilidad,
              updated_at: ahoraIso,
            },
            { onConflict: "medico_id" },
          );
        if (errTrib) throw errTrib;

        const { error: errConf } = await supabase
          .from("configuracion_facturacion_medico")
          .upsert(
            {
              medico_id: userId,
              establecimiento: estabNorm,
              punto_emision: puntoNorm,
              estado_firma: estadoFirma,
              fecha_caducidad_firma: caducidadStr,
              ambiente,
              proveedor_nombre: proveedorNombre.trim() || "Factuplan",
              estado_conexion: estadoConexion,
              updated_at: ahoraIso,
            },
            { onConflict: "medico_id" },
          );
        if (errConf) throw errConf;
      } else {
        const { error: errTrib } = await supabase
          .from("perfil_tributario_psicologo")
          .upsert(
            {
              psicologo_id: userId,
              ruc: rucLimpio,
              razon_social: razonSocial.trim().toUpperCase(),
              nombre_comercial: nombreComercial.trim() || null,
              direccion_matriz: direccionMatriz.trim(),
              obligado_contabilidad: obligadoContabilidad,
              fecha_actualizacion: ahoraIso,
            },
            { onConflict: "psicologo_id" },
          );
        if (errTrib) throw errTrib;

        const { error: errConf } = await supabase
          .from("configuracion_facturacion_psicologo")
          .upsert(
            {
              psicologo_id: userId,
              establecimiento: estabNorm,
              punto_emision: puntoNorm,
              estado_firma: estadoFirma,
              fecha_caducidad_firma: caducidadStr,
              ambiente,
              proveedor_nombre: proveedorNombre.trim() || "Factuplan",
              estado_conexion: estadoConexion,
              fecha_actualizacion: ahoraIso,
            },
            { onConflict: "psicologo_id" },
          );
        if (errConf) throw errConf;
      }

      setEstablecimiento(estabNorm);
      setPuntoEmision(puntoNorm);
      Alert.alert(
        "Configuración guardada",
        "Tu perfil tributario y parámetros SRI fueron actualizados.",
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo guardar la configuración tributaria.";
      Alert.alert("Error al guardar", msg);
    } finally {
      setGuardando(false);
    }
  };

  const abrirModalEmitir = () => {
    if (!ruc.trim() || !razonSocial.trim()) {
      Alert.alert(
        "Perfil tributario incompleto",
        "Primero completa y guarda tu RUC y Razón Social en la pestaña Perfil SRI.",
      );
      setActiveTab("config");
      return;
    }

    if (pagosDisponibles.length === 0) {
      Alert.alert(
        "Sin pagos pendientes por facturar",
        "Todos tus pagos registrados ya cuentan con comprobante o aún no tienes pagos registrados en Finanzas.",
      );
      return;
    }

    const primero = pagosDisponibles[0];
    setPagoSeleccionado(primero);
    setMontoServicio(primero.monto ? Number(primero.monto).toFixed(2) : "0.00");
    setReceptorNombre("CONSUMIDOR FINAL");
    setReceptorId("9999999999999");
    setReceptorCorreo("");
    setReceptorDireccion("Ecuador");
    setConceptoServicio(
      isMedico ? "Consulta Médica Profesional" : "Sesión de Psicología Clínica",
    );
    setModalEmitir(true);
  };

  const emitirFactura = async () => {
    if (!userId || !pagoSeleccionado) return;

    const montoNum = parseFloat(montoServicio.replace(",", "."));
    if (Number.isNaN(montoNum) || montoNum <= 0) {
      Alert.alert("Monto inválido", "Ingresa un valor mayor a 0.");
      return;
    }

    if (!receptorNombre.trim() || !receptorId.trim()) {
      Alert.alert(
        "Receptor requerido",
        "Ingresa el nombre y la identificación del cliente.",
      );
      return;
    }

    setEmitiendo(true);
    try {
      const estab = normalizarCodigo3(establecimiento || "001");
      const punto = normalizarCodigo3(puntoEmision || "001");
      const siguienteSeq = String(facturas.length + 1).padStart(9, "0");
      const secuencialCompleto = `${estab}-${punto}-${siguienteSeq}`;
      const referenciaInterna = `FAC-${Date.now().toString().slice(-6)}`;

      const emisorSnap: EmisorSnapshot = {
        ruc: ruc.replace(/\D/g, ""),
        razon_social: razonSocial.trim().toUpperCase(),
        nombre_comercial: nombreComercial.trim() || razonSocial.trim(),
        direccion_matriz: direccionMatriz.trim(),
        obligado_contabilidad: obligadoContabilidad,
      };

      const receptorSnap: ReceptorSnapshot = {
        nombre: receptorNombre.trim(),
        identificacion: receptorId.trim(),
        correo: receptorCorreo.trim() || undefined,
        direccion: receptorDireccion.trim() || "Ecuador",
      };

      const detallesSnap: DetalleFacturaItem[] = [
        {
          descripcion:
            conceptoServicio.trim() || "Servicios profesionales de salud",
          cantidad: 1,
          precio_unitario: montoNum,
          subtotal: montoNum,
        },
      ];

      const ahoraIso = new Date().toISOString();

      const { error } = isMedico
        ? await supabase.from("facturas_electronicas").insert([
            {
              medico_id: userId,
              pago_id: pagoSeleccionado.id,
              referencia_interna: referenciaInterna,
              secuencial_tributario: secuencialCompleto,
              estado_sri: "pendiente",
              datos_emisor_snapshot: emisorSnap,
              datos_receptor_snapshot: receptorSnap,
              detalles_snapshot: detallesSnap,
              fecha_emision: ahoraIso,
              fecha_actualizacion: ahoraIso,
            },
          ])
        : await supabase.from("facturas_electronicas").insert([
            {
              psicologo_id: userId,
              pago_id: pagoSeleccionado.id,
              referencia_interna: referenciaInterna,
              secuencial_tributario: secuencialCompleto,
              estado_sri: "pendiente",
              datos_emisor_snapshot: emisorSnap,
              datos_receptor_snapshot: receptorSnap,
              detalles_snapshot: detallesSnap,
              fecha_emision: ahoraIso,
              fecha_actualizacion: ahoraIso,
            },
          ]);

      if (error) throw error;

      setModalEmitir(false);
      await cargarTodo();
      Alert.alert(
        "Comprobante registrado",
        `Factura ${secuencialCompleto} creada y en cola para autorización del SRI.`,
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo emitir el comprobante.";
      Alert.alert("Error", msg);
    } finally {
      setEmitiendo(false);
    }
  };

  const abrirOGenerarRide = async (factura: FacturaRow) => {
    if (factura.ride_url) {
      Linking.openURL(factura.ride_url).catch(() =>
        Alert.alert("Error", "No se pudo abrir el enlace del RIDE."),
      );
      return;
    }

    setGenerandoRideId(factura.id);
    try {
      const em = factura.datos_emisor_snapshot || {
        ruc,
        razon_social: razonSocial,
        nombre_comercial: nombreComercial,
        direccion_matriz: direccionMatriz,
        obligado_contabilidad: obligadoContabilidad,
      };
      const rec = factura.datos_receptor_snapshot || {};
      const dets = Array.isArray(factura.detalles_snapshot)
        ? factura.detalles_snapshot
        : [];
      const total = dets.reduce(
        (acc, d) =>
          acc + (Number(d.subtotal) || Number(d.precio_unitario) || 0),
        0,
      );

      const filasHtml = dets
        .map(
          (d) => `
          <tr>
            <td>${d.cantidad || 1}</td>
            <td>${escaparHtml(d.descripcion || "Servicio clínico")}</td>
            <td style="text-align:right;">$${Number(d.precio_unitario || 0).toFixed(2)}</td>
            <td style="text-align:right;">$${Number(d.subtotal || 0).toFixed(2)}</td>
          </tr>
        `,
        )
        .join("");

      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8" />
            <style>
              body { font-family: Helvetica, Arial, sans-serif; color: #0f172a; padding: 24px; font-size: 12px; }
              .top { display: flex; justify-content: space-between; border-bottom: 2px solid ${accentColor}; padding-bottom: 12px; margin-bottom: 18px; }
              .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 14px; }
              h2 { margin: 0 0 6px 0; color: ${accentColor}; font-size: 16px; }
              table { width: 100%; border-collapse: collapse; margin-top: 10px; }
              th { background: #f1f5f9; text-align: left; padding: 8px; font-size: 11px; border-bottom: 1px solid #cbd5e1; }
              td { padding: 8px; border-bottom: 1px solid #e2e8f0; }
              .total-box { text-align: right; margin-top: 16px; font-size: 14px; }
            </style>
          </head>
          <body>
            <div class="top">
              <div>
                <h2>${escaparHtml(em.nombre_comercial || em.razon_social || "Consultorio Clínico")}</h2>
                <div><strong>Razón Social:</strong> ${escaparHtml(em.razon_social || "—")}</div>
                <div><strong>RUC:</strong> ${escaparHtml(em.ruc || "—")}</div>
                <div><strong>Dirección:</strong> ${escaparHtml(em.direccion_matriz || "—")}</div>
                <div><strong>Obligado a llevar contabilidad:</strong> ${em.obligado_contabilidad ? "SÍ" : "NO"}</div>
              </div>
              <div style="text-align:right;">
                <div><strong>FACTURA (RIDE)</strong></div>
                <div>N.º ${escaparHtml(factura.secuencial_tributario || factura.referencia_interna)}</div>
                <div><strong>Estado SRI:</strong> ${escaparHtml((factura.estado_sri || "pendiente").toUpperCase())}</div>
                <div><strong>Ambiente:</strong> ${ambiente === "produccion" ? "PRODUCCIÓN" : "PRUEBAS"}</div>
                <div><strong>Fecha:</strong> ${escaparHtml(formatearFechaCorta(factura.fecha_emision || factura.fecha_creacion))}</div>
              </div>
            </div>

            ${factura.clave_acceso ? `<div class="box"><strong>Clave de Acceso SRI:</strong><br/>${escaparHtml(factura.clave_acceso)}</div>` : ""}

            <div class="box">
              <div><strong>Cliente / Razón Social:</strong> ${escaparHtml(rec.nombre || "CONSUMIDOR FINAL")}</div>
              <div><strong>Identificación:</strong> ${escaparHtml(rec.identificacion || "9999999999999")}</div>
              ${rec.correo ? `<div><strong>Correo:</strong> ${escaparHtml(rec.correo)}</div>` : ""}
              ${rec.direccion ? `<div><strong>Dirección:</strong> ${escaparHtml(rec.direccion)}</div>` : ""}
            </div>

            <table>
              <thead>
                <tr>
                  <th style="width:55px;">Cant.</th>
                  <th>Descripción</th>
                  <th style="text-align:right; width:90px;">P. Unit.</th>
                  <th style="text-align:right; width:90px;">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                ${filasHtml || `<tr><td>1</td><td>Servicios de salud</td><td style="text-align:right;">$0.00</td><td style="text-align:right;">$0.00</td></tr>`}
              </tbody>
            </table>

            <div class="total-box">
              <div>Subtotal 0% (Servicios de salud): <strong>$${total.toFixed(2)}</strong></div>
              <div>IVA 0%: <strong>$0.00</strong></div>
              <div style="font-size:16px; margin-top:6px; color:${accentColor};">VALOR TOTAL: <strong>$${total.toFixed(2)} USD</strong></div>
            </div>
          </body>
        </html>
      `;

      const { uri } = await Print.printToFileAsync({ html });
      const disponible = await Sharing.isAvailableAsync();
      if (disponible) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: `RIDE ${factura.secuencial_tributario || factura.referencia_interna}`,
        });
      } else {
        await Print.printAsync({ html });
      }
    } catch (err: unknown) {
      Alert.alert(
        "Error RIDE",
        err instanceof Error ? err.message : "No se pudo generar el PDF.",
      );
    } finally {
      setGenerandoRideId(null);
    }
  };

  const facturasFiltradas = useMemo(() => {
    const q = busquedaFactura.trim().toLowerCase();
    if (!q) return facturas;
    return facturas.filter((f) => {
      const receptor = f.datos_receptor_snapshot?.nombre || "";
      return `${f.secuencial_tributario || ""} ${f.referencia_interna} ${f.clave_acceso || ""} ${receptor}`
        .toLowerCase()
        .includes(q);
    });
  }, [facturas, busquedaFactura]);

  if (cargando) {
    return (
      <SafeAreaView style={styles.centerBox}>
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color={accentColor} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {/* HEADER */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="arrow-back" size={22} color="#0f172a" />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Facturación SRI</Text>
            <Text style={styles.headerSub}>
              {ambiente === "produccion"
                ? "Ambiente Producción"
                : "Ambiente Pruebas"}
            </Text>
          </View>

          {activeTab === "config" ? (
            <TouchableOpacity
              style={[
                styles.actionHeaderBtn,
                { backgroundColor: accentColor },
                guardando && { opacity: 0.65 },
              ]}
              onPress={guardarConfiguracionSRI}
              disabled={guardando}
            >
              {guardando ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Text style={styles.actionHeaderText}>Guardar</Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.actionHeaderBtn, { backgroundColor: accentColor }]}
              onPress={abrirModalEmitir}
            >
              <Text style={styles.actionHeaderText}>+ Emitir</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* TABS */}
        <View style={styles.tabsRow}>
          <TouchableOpacity
            style={[
              styles.tabBtn,
              activeTab === "config" && {
                backgroundColor: softBgColor,
                borderColor: accentColor,
              },
            ]}
            onPress={() => setActiveTab("config")}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "config" && {
                  color: accentColor,
                  fontWeight: "800",
                },
              ]}
            >
              Perfil SRI
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabBtn,
              activeTab === "comprobantes" && {
                backgroundColor: softBgColor,
                borderColor: accentColor,
              },
            ]}
            onPress={() => setActiveTab("comprobantes")}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "comprobantes" && {
                  color: accentColor,
                  fontWeight: "800",
                },
              ]}
            >
              Comprobantes ({facturas.length})
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === "config" ? (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={accentColor}
              />
            }
          >
            {/* ESTADO DE FIRMA Y CONEXIÓN */}
            <View style={styles.statusBannerCard}>
              <View style={styles.statusMetric}>
                <Text style={styles.statusMetricLabel}>FIRMA .P12</Text>
                <Text
                  style={[
                    styles.statusMetricVal,
                    {
                      color: estadoFirma === "vigente" ? "#166534" : "#d97706",
                    },
                  ]}
                >
                  {estadoFirma.toUpperCase()}
                </Text>
              </View>
              <View style={styles.statusDivider} />
              <View style={styles.statusMetric}>
                <Text style={styles.statusMetricLabel}>CONEXIÓN</Text>
                <Text
                  style={[
                    styles.statusMetricVal,
                    {
                      color:
                        estadoConexion === "conectado" ? "#166534" : "#64748b",
                    },
                  ]}
                >
                  {estadoConexion.toUpperCase()}
                </Text>
              </View>
              <View style={styles.statusDivider} />
              <View style={styles.statusMetric}>
                <Text style={styles.statusMetricLabel}>SERIE</Text>
                <Text style={[styles.statusMetricVal, { color: accentColor }]}>
                  {normalizarCodigo3(establecimiento || "001")}-
                  {normalizarCodigo3(puntoEmision || "001")}
                </Text>
              </View>
            </View>

            {/* PERFIL TRIBUTARIO */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Datos del Emisor (SRI)</Text>

              <Text style={styles.label}>RUC (13 dígitos) *</Text>
              <TextInput
                style={styles.input}
                value={ruc}
                onChangeText={setRuc}
                keyboardType="number-pad"
                maxLength={13}
                placeholder="Ej. 1002345678001"
                placeholderTextColor="#94a3b8"
              />

              <Text style={styles.label}>Razón Social *</Text>
              <TextInput
                style={styles.input}
                value={razonSocial}
                onChangeText={setRazonSocial}
                placeholder="Apellidos y Nombres o Razón Social"
                placeholderTextColor="#94a3b8"
              />

              <Text style={styles.label}>Nombre Comercial</Text>
              <TextInput
                style={styles.input}
                value={nombreComercial}
                onChangeText={setNombreComercial}
                placeholder="Ej. Consultorio Clinesfera"
                placeholderTextColor="#94a3b8"
              />

              <Text style={styles.label}>Dirección Matriz *</Text>
              <TextInput
                style={styles.input}
                value={direccionMatriz}
                onChangeText={setDireccionMatriz}
                placeholder="Calle principal, número y ciudad"
                placeholderTextColor="#94a3b8"
              />

              <View style={styles.switchRow}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text style={styles.switchTitle}>
                    Obligado a llevar contabilidad
                  </Text>
                  <Text style={styles.switchSub}>
                    Requerido en la cabecera del RIDE y XML del SRI.
                  </Text>
                </View>
                <Switch
                  value={obligadoContabilidad}
                  onValueChange={setObligadoContabilidad}
                  trackColor={{ false: "#cbd5e1", true: accentColor }}
                  thumbColor="#ffffff"
                />
              </View>
            </View>

            {/* CONFIGURACIÓN DE EMISIÓN */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Parámetros de Emisión</Text>

              <View style={styles.rowInputs}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.label}>Establecimiento</Text>
                  <TextInput
                    style={styles.input}
                    value={establecimiento}
                    onChangeText={setEstablecimiento}
                    keyboardType="number-pad"
                    maxLength={3}
                    placeholder="001"
                    placeholderTextColor="#94a3b8"
                  />
                </View>
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <Text style={styles.label}>Punto de Emisión</Text>
                  <TextInput
                    style={styles.input}
                    value={puntoEmision}
                    onChangeText={setPuntoEmision}
                    keyboardType="number-pad"
                    maxLength={3}
                    placeholder="001"
                    placeholderTextColor="#94a3b8"
                  />
                </View>
              </View>

              <Text style={styles.label}>Ambiente SRI</Text>
              <View style={styles.rowInputs}>
                {(
                  [
                    { key: "testing", label: "Pruebas (Certificación)" },
                    { key: "produccion", label: "Producción" },
                  ] as const
                ).map((amb) => {
                  const activo = ambiente === amb.key;
                  return (
                    <TouchableOpacity
                      key={amb.key}
                      style={[
                        styles.chipBtn,
                        activo && {
                          backgroundColor: accentColor,
                          borderColor: accentColor,
                        },
                      ]}
                      onPress={() => setAmbiente(amb.key)}
                    >
                      <Text
                        style={[
                          styles.chipBtnText,
                          activo && { color: "#ffffff" },
                        ]}
                      >
                        {amb.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.label, { marginTop: 14 }]}>
                Proveedor de Facturación Electrónica
              </Text>
              <TextInput
                style={styles.input}
                value={proveedorNombre}
                onChangeText={setProveedorNombre}
                placeholder="Ej. Factuplan, Datil, SRI Directo"
                placeholderTextColor="#94a3b8"
              />

              <Text style={styles.label}>
                Estado de Firma Electrónica (.p12)
              </Text>
              <View style={styles.rowInputs}>
                {(["pendiente", "vigente", "caducada"] as const).map((est) => {
                  const activo = estadoFirma === est;
                  return (
                    <TouchableOpacity
                      key={est}
                      style={[
                        styles.chipBtn,
                        activo && {
                          backgroundColor: accentColor,
                          borderColor: accentColor,
                        },
                      ]}
                      onPress={() => setEstadoFirma(est)}
                    >
                      <Text
                        style={[
                          styles.chipBtnText,
                          activo && { color: "#ffffff" },
                        ]}
                      >
                        {est.charAt(0).toUpperCase() + est.slice(1)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.label, { marginTop: 14 }]}>
                Fecha de Caducidad de Firma (.p12)
              </Text>
              <TouchableOpacity
                style={styles.datePickerBtn}
                onPress={() => setShowDatePicker(true)}
              >
                <Ionicons
                  name="calendar-outline"
                  size={18}
                  color={accentColor}
                />
                <Text style={styles.datePickerText}>
                  {fechaCaducidadFirma
                    ? formatDateLocal(fechaCaducidadFirma)
                    : "Seleccionar fecha de vencimiento"}
                </Text>
              </TouchableOpacity>

              {showDatePicker && (
                <DateTimePicker
                  value={fechaCaducidadFirma || new Date()}
                  mode="date"
                  display="default"
                  onChange={(_e, d) => {
                    setShowDatePicker(Platform.OS === "ios");
                    if (d) setFechaCaducidadFirma(d);
                  }}
                />
              )}
            </View>

            <TouchableOpacity
              style={[
                styles.bottomSaveBtn,
                { backgroundColor: accentColor },
                guardando && { opacity: 0.65 },
              ]}
              onPress={guardarConfiguracionSRI}
              disabled={guardando}
              activeOpacity={0.85}
            >
              {guardando ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <>
                  <Ionicons name="save-outline" size={20} color="#ffffff" />
                  <Text style={styles.bottomSaveText}>
                    Guardar Configuración SRI
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }}>
            <View style={styles.searchBarWrap}>
              <View style={styles.searchBox}>
                <Ionicons name="search" size={18} color="#94a3b8" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Buscar por secuencial, cliente o clave..."
                  placeholderTextColor="#94a3b8"
                  value={busquedaFactura}
                  onChangeText={setBusquedaFactura}
                />
              </View>
            </View>

            <FlatList
              data={facturasFiltradas}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={accentColor}
                />
              }
              ListEmptyComponent={
                <View style={styles.emptyCard}>
                  <Ionicons name="receipt-outline" size={48} color="#cbd5e1" />
                  <Text style={styles.emptyTitle}>
                    Sin comprobantes emitidos
                  </Text>
                  <Text style={styles.emptySub}>
                    Emite tu primer comprobante electrónico vinculando un pago
                    registrado en Finanzas.
                  </Text>
                  <TouchableOpacity
                    style={[styles.emptyCta, { backgroundColor: accentColor }]}
                    onPress={abrirModalEmitir}
                  >
                    <Text style={styles.emptyCtaText}>+ Emitir Factura</Text>
                  </TouchableOpacity>
                </View>
              }
              renderItem={({ item }) => {
                const badge = obtenerBadgeSRI(item.estado_sri);
                const receptor =
                  item.datos_receptor_snapshot?.nombre || "CONSUMIDOR FINAL";
                const total = Array.isArray(item.detalles_snapshot)
                  ? item.detalles_snapshot.reduce(
                      (acc, d) => acc + (Number(d.subtotal) || 0),
                      0,
                    )
                  : 0;

                return (
                  <View style={styles.facturaCard}>
                    <View style={styles.facturaTop}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={styles.facturaSeq} numberOfLines={1}>
                          {item.secuencial_tributario ||
                            item.referencia_interna}
                        </Text>
                        <Text style={styles.facturaCliente} numberOfLines={1}>
                          {receptor}
                        </Text>
                        <Text style={styles.facturaFecha}>
                          {formatearFechaCorta(
                            item.fecha_emision || item.fecha_creacion,
                          )}
                        </Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={styles.facturaMonto}>
                          ${total.toFixed(2)}
                        </Text>
                        <View
                          style={[
                            styles.statusPill,
                            { backgroundColor: badge.bg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusPillText,
                              { color: badge.text },
                            ]}
                          >
                            {badge.label}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={styles.facturaActions}>
                      <TouchableOpacity
                        style={styles.facturaActionBtn}
                        disabled={generandoRideId === item.id}
                        onPress={() => abrirOGenerarRide(item)}
                      >
                        {generandoRideId === item.id ? (
                          <ActivityIndicator size="small" color={accentColor} />
                        ) : (
                          <>
                            <Ionicons
                              name="document-text-outline"
                              size={15}
                              color={accentColor}
                            />
                            <Text
                              style={[
                                styles.facturaActionText,
                                { color: accentColor },
                              ]}
                            >
                              RIDE PDF
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>

                      {item.xml_url ? (
                        <TouchableOpacity
                          style={styles.facturaActionBtn}
                          onPress={() =>
                            Linking.openURL(item.xml_url || "").catch(() =>
                              Alert.alert("Error", "No se pudo abrir el XML."),
                            )
                          }
                        >
                          <Ionicons
                            name="code-slash-outline"
                            size={15}
                            color="#0f172a"
                          />
                          <Text style={styles.facturaActionTextDark}>XML</Text>
                        </TouchableOpacity>
                      ) : null}

                      {item.clave_acceso ? (
                        <TouchableOpacity
                          style={styles.facturaActionBtn}
                          onPress={async () => {
                            await Clipboard.setStringAsync(
                              item.clave_acceso || "",
                            );
                            Alert.alert(
                              "Clave copiada",
                              "La clave de acceso SRI se copió al portapapeles.",
                            );
                          }}
                        >
                          <Ionicons
                            name="copy-outline"
                            size={15}
                            color="#0f172a"
                          />
                          <Text style={styles.facturaActionTextDark}>
                            Clave
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                );
              }}
            />
          </View>
        )}

        {/* MODAL EMITIR COMPROBANTE */}
        <Modal
          visible={modalEmitir}
          animationType="slide"
          transparent
          onRequestClose={() => setModalEmitir(false)}
        >
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.modalSheet}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Emitir Comprobante SRI</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalEmitir(false)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={styles.label}>Pago Asociado *</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, marginBottom: 14 }}
                >
                  {pagosDisponibles.map((p) => {
                    const activo = pagoSeleccionado?.id === p.id;
                    return (
                      <TouchableOpacity
                        key={p.id}
                        style={[
                          styles.pagoChip,
                          activo && {
                            backgroundColor: softBgColor,
                            borderColor: accentColor,
                          },
                        ]}
                        onPress={() => {
                          setPagoSeleccionado(p);
                          if (p.monto) {
                            setMontoServicio(Number(p.monto).toFixed(2));
                          }
                        }}
                      >
                        <Text
                          style={[
                            styles.pagoChipTitle,
                            activo && { color: accentColor },
                          ]}
                          numberOfLines={1}
                        >
                          ${Number(p.monto || 0).toFixed(2)} •{" "}
                          {p.referencia_unica || "Pago"}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <Text style={styles.label}>
                  Nombre / Razón Social Receptor *
                </Text>
                <TextInput
                  style={styles.input}
                  value={receptorNombre}
                  onChangeText={setReceptorNombre}
                  placeholder="CONSUMIDOR FINAL"
                  placeholderTextColor="#94a3b8"
                />

                <Text style={styles.label}>Cédula / RUC Receptor *</Text>
                <TextInput
                  style={styles.input}
                  value={receptorId}
                  onChangeText={setReceptorId}
                  keyboardType="number-pad"
                  placeholder="9999999999999"
                  placeholderTextColor="#94a3b8"
                />

                <Text style={styles.label}>Correo para envío de RIDE/XML</Text>
                <TextInput
                  style={styles.input}
                  value={receptorCorreo}
                  onChangeText={setReceptorCorreo}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  placeholder="paciente@correo.com"
                  placeholderTextColor="#94a3b8"
                />

                <Text style={styles.label}>Concepto del Servicio *</Text>
                <TextInput
                  style={styles.input}
                  value={conceptoServicio}
                  onChangeText={setConceptoServicio}
                  placeholder="Servicios profesionales de salud"
                  placeholderTextColor="#94a3b8"
                />

                <Text style={styles.label}>Valor Total (USD - IVA 0%) *</Text>
                <TextInput
                  style={styles.input}
                  value={montoServicio}
                  onChangeText={setMontoServicio}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor="#94a3b8"
                />

                <TouchableOpacity
                  style={[
                    styles.bottomSaveBtn,
                    { backgroundColor: accentColor, marginBottom: 18 },
                    emitiendo && { opacity: 0.65 },
                  ]}
                  onPress={emitirFactura}
                  disabled={emitiendo}
                >
                  {emitiendo ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.bottomSaveText}>
                      Registrar Comprobante
                    </Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </KeyboardAvoidingView>
          </View>
        </Modal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#ffffff" },
  container: { flex: 1, backgroundColor: "#f8fafc" },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f8fafc",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    justifyContent: "center",
    alignItems: "center",
  },
  headerCenter: { flex: 1, alignItems: "center", paddingHorizontal: 8 },
  headerTitle: { fontSize: 17, fontWeight: "900", color: "#0f172a" },
  headerSub: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748b",
    marginTop: 1,
  },
  actionHeaderBtn: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 10,
    minWidth: 74,
    alignItems: "center",
  },
  actionHeaderText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  tabsRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
    alignItems: "center",
  },
  tabText: { fontSize: 13, fontWeight: "700", color: "#64748b" },
  scrollContent: { padding: 20, paddingBottom: 50, gap: 16 },
  statusBannerCard: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
  },
  statusMetric: { flex: 1, alignItems: "center" },
  statusMetricLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: "#94a3b8",
    letterSpacing: 0.6,
  },
  statusMetricVal: { fontSize: 12, fontWeight: "900", marginTop: 3 },
  statusDivider: { width: 1, height: 28, backgroundColor: "#e2e8f0" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 14,
  },
  label: {
    fontSize: 11,
    fontWeight: "800",
    color: "#475569",
    textTransform: "uppercase",
    marginBottom: 6,
  },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#0f172a",
    marginBottom: 14,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 6,
  },
  switchTitle: { fontSize: 14, fontWeight: "800", color: "#0f172a" },
  switchSub: { fontSize: 12, color: "#64748b", marginTop: 2 },
  rowInputs: { flexDirection: "row", gap: 8 },
  chipBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
    alignItems: "center",
  },
  chipBtnText: { fontSize: 12, fontWeight: "700", color: "#475569" },
  datePickerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  datePickerText: { fontSize: 14, fontWeight: "700", color: "#0f172a" },
  bottomSaveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
    borderRadius: 16,
  },
  bottomSaveText: { color: "#ffffff", fontSize: 15, fontWeight: "900" },
  searchBarWrap: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: "#0f172a" },
  listContent: { padding: 20, paddingBottom: 40 },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 32,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0f172a",
    marginTop: 12,
  },
  emptySub: {
    fontSize: 13,
    color: "#64748b",
    textAlign: "center",
    marginTop: 6,
    lineHeight: 19,
  },
  emptyCta: {
    marginTop: 16,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  emptyCtaText: { color: "#ffffff", fontSize: 14, fontWeight: "800" },
  facturaCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 12,
  },
  facturaTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  facturaSeq: { fontSize: 14, fontWeight: "900", color: "#0f172a" },
  facturaCliente: {
    fontSize: 13,
    fontWeight: "700",
    color: "#334155",
    marginTop: 2,
  },
  facturaFecha: { fontSize: 11, color: "#64748b", marginTop: 2 },
  facturaMonto: { fontSize: 16, fontWeight: "900", color: "#0f172a" },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginTop: 4,
  },
  statusPillText: { fontSize: 10, fontWeight: "800" },
  facturaActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  facturaActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  facturaActionText: { fontSize: 12, fontWeight: "800" },
  facturaActionTextDark: { fontSize: 12, fontWeight: "800", color: "#0f172a" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    maxHeight: "88%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalTitle: { fontSize: 19, fontWeight: "900", color: "#0f172a" },
  modalCloseBtn: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
  },
  pagoChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    maxWidth: 220,
  },
  pagoChipTitle: { fontSize: 12, fontWeight: "800", color: "#334155" },
});
