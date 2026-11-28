import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
  RefreshControl,
  Linking,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";
type TabFinanzas = "recaudacion" | "pagos";

interface PagoRow {
  id: string;
  referencia_unica?: string | null;
  metodo_pago?: string | null;
  monto?: number | null;
  estado?: string | null;
  fecha_creacion?: string | null;
}

interface RecaudacionRow {
  id: string;
  cita_id: string;
  monto_pagado?: number | null;
  comprobante_url?: string | null;
  estado_pago?: string | null;
  creado_el?: string | null;
  citas?:
    | {
        nombre_paciente?: string | null;
        fecha?: string | null;
        hora_inicio?: string | null;
      }
    | {
        nombre_paciente?: string | null;
        fecha?: string | null;
        hora_inicio?: string | null;
      }[]
    | null;
}

interface FinancialScreenProps {
  route: {
    params?: {
      session?: Session | null;
      userRole?: RolUsuario | null;
    };
  };
}

function getRoleAccent(role: RolUsuario): string {
  if (role === "medico") return "#0d9488";
  if (role === "secretaria") return "#0284c7";
  return "#4f46e5";
}

function getRoleSoftBg(role: RolUsuario): string {
  if (role === "medico") return "#ccfbf1";
  if (role === "secretaria") return "#e0f2fe";
  return "#e0e7ff";
}

function generarUuidV4(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function obtenerCitaDeRecaudacion(item: RecaudacionRow) {
  if (!item.citas) return null;
  return Array.isArray(item.citas) ? item.citas[0] || null : item.citas;
}

function obtenerBadgePago(estado?: string | null): {
  bg: string;
  text: string;
  label: string;
  esPositivo: boolean;
} {
  const e = (estado || "pendiente").toLowerCase();
  if (
    e === "aprobado" ||
    e === "confirmado" ||
    e === "pagado" ||
    e === "comprobante_recibido"
  ) {
    return {
      bg: "#dcfce7",
      text: "#166534",
      label: e.replace(/_/g, " "),
      esPositivo: true,
    };
  }
  if (e === "rechazado" || e === "cancelado") {
    return {
      bg: "#fee2e2",
      text: "#991b1b",
      label: e.replace(/_/g, " "),
      esPositivo: false,
    };
  }
  return {
    bg: "#fef3c7",
    text: "#92400e",
    label: e.replace(/_/g, " "),
    esPositivo: false,
  };
}

export default function FinancialScreen({ route }: FinancialScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const accentColor = getRoleAccent(userRole);
  const softBgColor = getRoleSoftBg(userRole);

  const isFocused = useIsFocused();

  const [activeTab, setActiveTab] = useState<TabFinanzas>("recaudacion");
  const [profesionalObjetivo, setProfesionalObjetivo] = useState<{
    columna: "medico_id" | "psicologo_id";
    id: string;
  } | null>(null);

  const [pagos, setPagos] = useState<PagoRow[]>([]);
  const [recaudaciones, setRecaudaciones] = useState<RecaudacionRow[]>([]);
  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);

  // Modal de Nuevo Pago Manual
  const [modalVisible, setModalVisible] = useState(false);
  const [monto, setMonto] = useState("");
  const [referencia, setReferencia] = useState("");
  const [metodoPago, setMetodoPago] = useState<
    "efectivo" | "transferencia" | "tarjeta"
  >("efectivo");
  const [guardando, setGuardando] = useState(false);

  const cargarFinanzas = useCallback(async () => {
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

      let columna: "medico_id" | "psicologo_id" =
        userRole === "medico" ? "medico_id" : "psicologo_id";
      let ownerId = currentSession.user.id;

      if (userRole === "secretaria") {
        const { data: secRow } = await supabase
          .from("perfil_secretaria")
          .select("psicologo_id, medico_id")
          .eq("id", currentSession.user.id)
          .maybeSingle();

        if (secRow?.medico_id) {
          columna = "medico_id";
          ownerId = secRow.medico_id;
        } else if (secRow?.psicologo_id) {
          columna = "psicologo_id";
          ownerId = secRow.psicologo_id;
        }
      }

      setProfesionalObjetivo({ columna, id: ownerId });

      const [resRecaudacion, resPagos] = await Promise.all([
        supabase
          .from("recaudacion_pacientes")
          .select(
            "id, cita_id, monto_pagado, comprobante_url, estado_pago, creado_el, citas ( nombre_paciente, fecha, hora_inicio )",
          )
          .eq(columna, ownerId)
          .order("creado_el", { ascending: false })
          .limit(30),
        supabase
          .from("pagos")
          .select("*")
          .eq(columna, ownerId)
          .order("fecha_creacion", { ascending: false })
          .limit(30),
      ]);

      if (!resRecaudacion.error && resRecaudacion.data) {
        setRecaudaciones(resRecaudacion.data as unknown as RecaudacionRow[]);
      }

      if (!resPagos.error && resPagos.data) {
        setPagos(resPagos.data as PagoRow[]);
      }
    } catch (error) {
      console.error("Error al cargar finanzas:", error);
    } finally {
      setCargando(false);
      setRefreshing(false);
    }
  }, [sessionParam, userRole]);

  useEffect(() => {
    if (isFocused) {
      cargarFinanzas();
    }
  }, [isFocused, cargarFinanzas]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarFinanzas();
  };

  const totalAprobadoRecaudacion = recaudaciones.reduce((acc, item) => {
    const est = (item.estado_pago || "").toLowerCase();
    if (est === "aprobado" || est === "confirmado" || est === "pagado") {
      return acc + (Number(item.monto_pagado) || 0);
    }
    return acc;
  }, 0);

  const totalAprobadoPagos = pagos.reduce((acc, pago) => {
    const est = (pago.estado || "").toLowerCase();
    if (
      est === "aprobado" ||
      est === "confirmado" ||
      est === "comprobante_recibido"
    ) {
      return acc + (Number(pago.monto) || 0);
    }
    return acc;
  }, 0);

  const totalRecaudado = totalAprobadoRecaudacion + totalAprobadoPagos;

  const pendientesRevision = recaudaciones.filter(
    (r) => (r.estado_pago || "").toLowerCase() === "en_revision",
  ).length;

  const registrarPagoManual = async () => {
    const montoNormalizado = parseFloat(monto.replace(",", "."));
    if (Number.isNaN(montoNormalizado) || montoNormalizado <= 0) {
      Alert.alert(
        "Monto Inválido",
        "Por favor ingresa un valor numérico mayor a 0.",
      );
      return;
    }

    if (!profesionalObjetivo) {
      Alert.alert(
        "Sesión no disponible",
        "No se pudo identificar el consultorio activo.",
      );
      return;
    }

    setGuardando(true);
    try {
      const refFinal =
        referencia.trim() ||
        `Pago ${metodoPago} ${new Date().toLocaleDateString("es-ES")}`;

      const { error } = await supabase.from("pagos").insert([
        {
          [profesionalObjetivo.columna]: profesionalObjetivo.id,
          referencia_unica: refFinal,
          entidad_tipo: "cita",
          entidad_id: generarUuidV4(),
          metodo_pago: metodoPago,
          monto: montoNormalizado,
          monto_esperado: montoNormalizado,
          monto_aplicado: montoNormalizado,
          saldo_actual: 0,
          estado: "confirmado",
          fecha_validacion: new Date().toISOString(),
        },
      ]);

      if (error) throw error;

      setMonto("");
      setReferencia("");
      setMetodoPago("efectivo");
      setModalVisible(false);
      setActiveTab("pagos");
      await cargarFinanzas();
      Alert.alert("Pago registrado", "El ingreso se registró correctamente.");
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "Hubo un problema al registrar el pago.";
      Alert.alert("Error al guardar", msg);
    } finally {
      setGuardando(false);
    }
  };

  const verComprobante = async (path?: string | null) => {
    if (!path) {
      Alert.alert("Sin comprobante", "Este registro no tiene archivo adjunto.");
      return;
    }

    try {
      if (path.startsWith("http://") || path.startsWith("https://")) {
        await Linking.openURL(path);
        return;
      }

      const { data, error } = await supabase.storage
        .from("comprobantes_pacientes")
        .createSignedUrl(path, 300);

      if (error || !data?.signedUrl) {
        throw new Error(error?.message || "No se pudo abrir el comprobante.");
      }

      await Linking.openURL(data.signedUrl);
    } catch (err: unknown) {
      Alert.alert(
        "No se pudo abrir",
        err instanceof Error ? err.message : "Intenta nuevamente.",
      );
    }
  };

  const actualizarEstadoRecaudacion = (
    item: RecaudacionRow,
    nuevoEstado: "aprobado" | "rechazado",
  ) => {
    const titulo =
      nuevoEstado === "aprobado" ? "Aprobar Pago" : "Rechazar Pago";
    const mensaje =
      nuevoEstado === "aprobado"
        ? "¿Confirmas que el dinero ingresó a tu cuenta? La cita asociada pasará a confirmada."
        : "¿Deseas marcar este comprobante como rechazado?";

    Alert.alert(titulo, mensaje, [
      { text: "Cancelar", style: "cancel" },
      {
        text: nuevoEstado === "aprobado" ? "Aprobar" : "Rechazar",
        style: nuevoEstado === "rechazado" ? "destructive" : "default",
        onPress: async () => {
          setProcesandoId(item.id);
          try {
            const { error: errRec } = await supabase
              .from("recaudacion_pacientes")
              .update({ estado_pago: nuevoEstado })
              .eq("id", item.id);

            if (errRec) throw errRec;

            if (nuevoEstado === "aprobado" && item.cita_id) {
              await supabase
                .from("citas")
                .update({ estado: "confirmed" })
                .eq("id", item.cita_id);
            }

            await cargarFinanzas();
          } catch (err: unknown) {
            Alert.alert(
              "Error",
              err instanceof Error
                ? err.message
                : "No se pudo actualizar el estado del pago.",
            );
          } finally {
            setProcesandoId(null);
          }
        },
      },
    ]);
  };

  const formatearFecha = (fechaString?: string | null) => {
    if (!fechaString) return "Fecha desconocida";
    const fecha = new Date(fechaString);
    if (Number.isNaN(fecha.getTime())) return fechaString;
    return `${fecha.getDate()} ${fecha.toLocaleString("es-ES", { month: "short" })}, ${String(fecha.getHours()).padStart(2, "0")}:${String(fecha.getMinutes()).padStart(2, "0")}`;
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.container}>
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Finanzas</Text>
            <Text style={styles.headerSubtitle}>
              Recaudación y movimientos del consultorio
            </Text>
          </View>
          <TouchableOpacity style={styles.iconButton} onPress={onRefresh}>
            <Ionicons name="refresh" size={20} color={accentColor} />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.contentContainer}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={accentColor}
            />
          }
        >
          {/* TARJETA DE BALANCE */}
          <View
            style={[
              styles.balanceCard,
              { backgroundColor: accentColor, shadowColor: accentColor },
            ]}
          >
            <View style={styles.balanceHeader}>
              <Text style={styles.balanceSubtitle}>Recaudación Validada</Text>
              <Ionicons
                name="wallet-outline"
                size={22}
                color="rgba(255,255,255,0.85)"
              />
            </View>
            <Text style={styles.balanceAmount}>
              ${totalRecaudado.toFixed(2)}
            </Text>
            <View style={styles.balanceFooterRow}>
              <View style={styles.trendContainer}>
                <Ionicons name="time-outline" size={14} color="#ffffff" />
                <Text style={styles.trendText}>
                  {pendientesRevision} comprobante(s) por revisar
                </Text>
              </View>
            </View>
          </View>

          {/* BOTÓN REGISTRAR PAGO MANUAL */}
          <TouchableOpacity
            style={[styles.primaryButton, { backgroundColor: "#0f172a" }]}
            activeOpacity={0.85}
            onPress={() => setModalVisible(true)}
          >
            <Ionicons name="add-circle-outline" size={22} color="#ffffff" />
            <Text style={styles.primaryButtonText}>Registrar Pago Manual</Text>
          </TouchableOpacity>

          {/* PESTAÑAS RECAUDACIÓN / PAGOS */}
          <View style={styles.tabsRow}>
            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === "recaudacion" && {
                  backgroundColor: softBgColor,
                  borderColor: accentColor,
                },
              ]}
              onPress={() => setActiveTab("recaudacion")}
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === "recaudacion" && {
                    color: accentColor,
                    fontWeight: "800",
                  },
                ]}
              >
                Comprobantes ({recaudaciones.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === "pagos" && {
                  backgroundColor: softBgColor,
                  borderColor: accentColor,
                },
              ]}
              onPress={() => setActiveTab("pagos")}
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === "pagos" && {
                    color: accentColor,
                    fontWeight: "800",
                  },
                ]}
              >
                Pagos ({pagos.length})
              </Text>
            </TouchableOpacity>
          </View>

          {cargando ? (
            <ActivityIndicator
              size="large"
              color={accentColor}
              style={{ marginTop: 32 }}
            />
          ) : activeTab === "recaudacion" ? (
            recaudaciones.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="receipt-outline" size={44} color="#cbd5e1" />
                <Text style={styles.emptyText}>
                  No hay comprobantes de pacientes registrados aún.
                </Text>
              </View>
            ) : (
              recaudaciones.map((item) => {
                const cita = obtenerCitaDeRecaudacion(item);
                const badge = obtenerBadgePago(item.estado_pago);
                const enRevision =
                  (item.estado_pago || "").toLowerCase() === "en_revision";

                return (
                  <View key={item.id} style={styles.recaudacionCard}>
                    <View style={styles.recaudacionTop}>
                      <View style={{ flex: 1, marginRight: 10 }}>
                        <Text
                          style={styles.transactionPatient}
                          numberOfLines={1}
                        >
                          {cita?.nombre_paciente || "Consulta Clínica"}
                        </Text>
                        <Text style={styles.transactionDate}>
                          {cita?.fecha
                            ? `Cita: ${cita.fecha} ${(cita.hora_inicio || "").slice(0, 5)}`
                            : formatearFecha(item.creado_el)}
                        </Text>
                      </View>
                      <View style={styles.transactionAmountContainer}>
                        <Text style={styles.transactionAmount}>
                          ${Number(item.monto_pagado || 0).toFixed(2)}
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

                    <View style={styles.recaudacionActions}>
                      {item.comprobante_url ? (
                        <TouchableOpacity
                          style={styles.receiptBtn}
                          onPress={() => verComprobante(item.comprobante_url)}
                        >
                          <Ionicons
                            name="document-attach-outline"
                            size={16}
                            color={accentColor}
                          />
                          <Text
                            style={[
                              styles.receiptBtnText,
                              { color: accentColor },
                            ]}
                          >
                            Ver Comprobante
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <View />
                      )}

                      {enRevision && (
                        <View style={styles.reviewBtnsRow}>
                          <TouchableOpacity
                            style={styles.rejectBtn}
                            disabled={procesandoId === item.id}
                            onPress={() =>
                              actualizarEstadoRecaudacion(item, "rechazado")
                            }
                          >
                            <Ionicons name="close" size={16} color="#dc2626" />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.approveBtn}
                            disabled={procesandoId === item.id}
                            onPress={() =>
                              actualizarEstadoRecaudacion(item, "aprobado")
                            }
                          >
                            {procesandoId === item.id ? (
                              <ActivityIndicator size="small" color="#ffffff" />
                            ) : (
                              <>
                                <Ionicons
                                  name="checkmark"
                                  size={16}
                                  color="#ffffff"
                                />
                                <Text style={styles.approveBtnText}>
                                  Aprobar
                                </Text>
                              </>
                            )}
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  </View>
                );
              })
            )
          ) : pagos.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="card-outline" size={44} color="#cbd5e1" />
              <Text style={styles.emptyText}>
                No hay pagos manuales ni transacciones registradas aún.
              </Text>
            </View>
          ) : (
            pagos.map((pago) => {
              const badge = obtenerBadgePago(pago.estado);
              return (
                <View key={pago.id} style={styles.transactionCard}>
                  <View
                    style={[
                      styles.iconContainer,
                      { backgroundColor: badge.bg },
                    ]}
                  >
                    <Ionicons
                      name={badge.esPositivo ? "checkmark" : "time"}
                      size={20}
                      color={badge.text}
                    />
                  </View>

                  <View style={styles.transactionDetails}>
                    <Text style={styles.transactionPatient} numberOfLines={1}>
                      {pago.referencia_unica || "Transferencia"}
                    </Text>
                    <Text style={styles.transactionDate}>
                      {formatearFecha(pago.fecha_creacion)}
                      {pago.metodo_pago ? ` • ${pago.metodo_pago}` : ""}
                    </Text>
                  </View>

                  <View style={styles.transactionAmountContainer}>
                    <Text style={styles.transactionAmount}>
                      ${Number(pago.monto || 0).toFixed(2)}
                    </Text>
                    <Text
                      style={[styles.transactionStatus, { color: badge.text }]}
                    >
                      {badge.label}
                    </Text>
                  </View>
                </View>
              );
            })
          )}

          <View style={styles.bottomSpacer} />
        </ScrollView>

        {/* MODAL NUEVO PAGO MANUAL */}
        <Modal
          animationType="slide"
          transparent={true}
          visible={modalVisible}
          onRequestClose={() => setModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.modalContent}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Nuevo Ingreso Manual</Text>
                <TouchableOpacity
                  onPress={() => setModalVisible(false)}
                  style={styles.iconButtonSmall}
                >
                  <Ionicons name="close" size={20} color="#64748b" />
                </TouchableOpacity>
              </View>

              <Text style={styles.inputLabel}>Monto (USD) *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="0.00"
                placeholderTextColor="#94a3b8"
                keyboardType="decimal-pad"
                value={monto}
                onChangeText={setMonto}
              />

              <Text style={styles.inputLabel}>Referencia o Paciente</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Ej. Consulta Juan Pérez"
                placeholderTextColor="#94a3b8"
                value={referencia}
                onChangeText={setReferencia}
              />

              <Text style={styles.inputLabel}>Método de Pago</Text>
              <View style={styles.metodosRow}>
                {(["efectivo", "transferencia", "tarjeta"] as const).map(
                  (m) => {
                    const activo = metodoPago === m;
                    return (
                      <TouchableOpacity
                        key={m}
                        style={[
                          styles.metodoChip,
                          activo && {
                            backgroundColor: accentColor,
                            borderColor: accentColor,
                          },
                        ]}
                        onPress={() => setMetodoPago(m)}
                      >
                        <Text
                          style={[
                            styles.metodoChipText,
                            activo && { color: "#ffffff" },
                          ]}
                        >
                          {m.charAt(0).toUpperCase() + m.slice(1)}
                        </Text>
                      </TouchableOpacity>
                    );
                  },
                )}
              </View>

              <TouchableOpacity
                style={[
                  styles.primaryButton,
                  {
                    backgroundColor: accentColor,
                    marginTop: 18,
                    marginBottom: 0,
                  },
                  guardando && { opacity: 0.65 },
                ]}
                onPress={registrarPagoManual}
                disabled={guardando}
              >
                {guardando ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <>
                    <Ionicons name="save-outline" size={20} color="#ffffff" />
                    <Text style={styles.primaryButtonText}>Guardar Pago</Text>
                  </>
                )}
              </TouchableOpacity>
            </KeyboardAvoidingView>
          </View>
        </Modal>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#ffffff" },
  container: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  headerTitle: { fontSize: 28, fontWeight: "900", color: "#0f172a" },
  headerSubtitle: {
    fontSize: 13,
    color: "#64748b",
    fontWeight: "600",
    marginTop: 2,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#f8fafc",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  iconButtonSmall: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
  },
  contentContainer: { flex: 1, paddingHorizontal: 20, paddingTop: 18 },
  balanceCard: {
    borderRadius: 24,
    padding: 22,
    marginBottom: 16,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 6,
  },
  balanceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  balanceSubtitle: {
    fontSize: 14,
    color: "rgba(255,255,255,0.85)",
    fontWeight: "700",
  },
  balanceAmount: {
    fontSize: 38,
    fontWeight: "900",
    color: "#ffffff",
    marginBottom: 12,
    letterSpacing: -0.5,
  },
  balanceFooterRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  trendContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  trendText: { color: "#ffffff", fontWeight: "700", fontSize: 12 },
  primaryButton: {
    flexDirection: "row",
    paddingVertical: 15,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 18,
    gap: 8,
  },
  primaryButtonText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  tabsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#ffffff",
    alignItems: "center",
  },
  tabText: { fontSize: 13, fontWeight: "700", color: "#64748b" },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 32,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  emptyText: {
    color: "#94a3b8",
    textAlign: "center",
    marginTop: 12,
    fontSize: 14,
    fontWeight: "600",
  },
  recaudacionCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  recaudacionTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  recaudacionActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  receiptBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  receiptBtnText: { fontSize: 12, fontWeight: "800" },
  reviewBtnsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rejectBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    justifyContent: "center",
    alignItems: "center",
  },
  approveBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#10b981",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  approveBtnText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  transactionCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    padding: 15,
    borderRadius: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  transactionDetails: { flex: 1, marginRight: 8 },
  transactionPatient: {
    fontSize: 15,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 3,
  },
  transactionDate: { fontSize: 12, color: "#64748b", fontWeight: "500" },
  transactionAmountContainer: { alignItems: "flex-end" },
  transactionAmount: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 4,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  transactionStatus: {
    fontSize: 11,
    fontWeight: "800",
    textTransform: "capitalize",
  },
  bottomSpacer: { height: 40 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    paddingBottom: 34,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 18,
  },
  modalTitle: { fontSize: 20, fontWeight: "900", color: "#0f172a" },
  inputLabel: {
    color: "#475569",
    fontSize: 12,
    marginBottom: 8,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  textInput: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 14,
    color: "#0f172a",
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    marginBottom: 16,
  },
  metodosRow: {
    flexDirection: "row",
    gap: 8,
  },
  metodoChip: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
    alignItems: "center",
  },
  metodoChipText: { fontSize: 13, fontWeight: "700", color: "#64748b" },
});
