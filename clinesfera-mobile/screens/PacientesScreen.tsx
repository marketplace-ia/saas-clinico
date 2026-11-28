import React, { useState, useEffect, useCallback } from "react";
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";

interface Paciente {
  id: string;
  nombres?: string | null;
  apellidos?: string | null;
  nombre_completo?: string | null;
  email?: string | null;
  telefono?: string | null;
  identificacion?: string | null;
  fecha_nacimiento?: string | null;
  estado?: string | null;
  creado_en?: string | null;
}

interface SubResponse {
  estado: string;
  plan_id: string;
  planes: { nombre: string } | { nombre: string }[] | null;
}

interface PacientesScreenProps {
  route: {
    params?: {
      session?: Session | null;
      userRole?: RolUsuario | null;
    };
  };
  navigation: {
    navigate: (screen: string, params?: Record<string, unknown>) => void;
  };
}

const LIMITE_ESENCIAL = 50;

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

function formatearFechaYYYYMMDD(date: Date): string {
  const anio = date.getFullYear();
  const mes = String(date.getMonth() + 1).padStart(2, "0");
  const dia = String(date.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

export default function PacientesScreen({
  route,
  navigation,
}: PacientesScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const accentColor = getRoleAccent(userRole);
  const softBgColor = getRoleSoftBg(userRole);

  const isFocused = useIsFocused();

  const [sessionActiva, setSessionActiva] = useState<Session | null>(
    sessionParam,
  );
  const [profesionalObjetivo, setProfesionalObjetivo] = useState<{
    columna: "medico_id" | "psicologo_id";
    id: string;
  } | null>(null);

  const [pacientes, setPacientes] = useState<Paciente[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [planActual, setPlanActual] = useState("Gratuito");

  // Modal de registro de nuevo paciente
  const [modalVisible, setModalVisible] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [nombres, setNombres] = useState("");
  const [apellidos, setApellidos] = useState("");
  const [identificacion, setIdentificacion] = useState("");
  const [telefono, setTelefono] = useState("");
  const [email, setEmail] = useState("");
  const [fechaNacimiento, setFechaNacimiento] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);

  const esPlanBasico =
    planActual.toLowerCase() === "gratuito" ||
    planActual.toLowerCase() === "esencial";

  const cargarPacientes = useCallback(async () => {
    try {
      let currentSession = sessionParam;
      if (!currentSession?.user?.id) {
        const { data } = await supabase.auth.getSession();
        currentSession = data.session;
      }

      if (!currentSession?.user?.id) {
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setSessionActiva(currentSession);
      const userId = currentSession.user.id;

      let columna: "medico_id" | "psicologo_id" =
        userRole === "medico" ? "medico_id" : "psicologo_id";
      let ownerId = userId;

      if (userRole === "secretaria") {
        const { data: secRow } = await supabase
          .from("perfil_secretaria")
          .select("psicologo_id, medico_id")
          .eq("id", userId)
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

      const { data, error } = await supabase
        .from("pacientes")
        .select("*")
        .eq(columna, ownerId);

      if (!error && data) {
        const ordenados = [...(data as Paciente[])].sort((a, b) => {
          const nombreA =
            `${a.nombres || ""} ${a.apellidos || ""}`.trim() ||
            a.nombre_completo ||
            "";
          const nombreB =
            `${b.nombres || ""} ${b.apellidos || ""}`.trim() ||
            b.nombre_completo ||
            "";
          return nombreA.localeCompare(nombreB, "es");
        });
        setPacientes(ordenados);
      }

      // Verificar plan activo del tenant
      const { data: tu } = await supabase
        .from("tenant_users")
        .select("tenant_id")
        .eq("usuario_id", ownerId)
        .maybeSingle();

      if (tu?.tenant_id) {
        const { data: sub } = await supabase
          .from("tenant_subscriptions")
          .select("estado, plan_id, planes ( nombre )")
          .eq("tenant_id", tu.tenant_id)
          .maybeSingle();

        let nombreDelPlan = "Gratuito";
        if (sub && (sub.estado === "active" || sub.estado === "confirmado")) {
          const subData = sub as unknown as SubResponse;
          if (Array.isArray(subData.planes)) {
            nombreDelPlan = subData.planes[0]?.nombre || "Esencial";
          } else if (subData.planes && typeof subData.planes === "object") {
            nombreDelPlan = subData.planes.nombre || "Esencial";
          }
        }
        setPlanActual(nombreDelPlan);
      }
    } catch (error) {
      console.error("Error cargando pacientes:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [sessionParam, userRole]);

  useEffect(() => {
    if (isFocused) {
      cargarPacientes();
    }
  }, [isFocused, cargarPacientes]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarPacientes();
  };

  const abrirModalNuevo = () => {
    if (esPlanBasico && pacientes.length >= LIMITE_ESENCIAL) {
      Alert.alert(
        "Límite de Pacientes Alcanzado",
        `Has llegado al límite de ${LIMITE_ESENCIAL} pacientes de tu plan ${planActual}. Mejora a Plan Élite para registrar pacientes ilimitados.`,
      );
      return;
    }
    setModalVisible(true);
  };

  const limpiarFormulario = () => {
    setNombres("");
    setApellidos("");
    setIdentificacion("");
    setTelefono("");
    setEmail("");
    setFechaNacimiento(null);
    setShowDatePicker(false);
  };

  const guardarPaciente = async () => {
    const nombresLimpios = nombres.trim();
    const apellidosLimpios = apellidos.trim();

    if (!nombresLimpios || !apellidosLimpios) {
      Alert.alert(
        "Datos requeridos",
        "Por favor ingresa los nombres y apellidos del paciente.",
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
      const { data: tu } = await supabase
        .from("tenant_users")
        .select("tenant_id")
        .eq("usuario_id", profesionalObjetivo.id)
        .maybeSingle();

      const nombreCompleto = `${nombresLimpios} ${apellidosLimpios}`.trim();

      const { error } = await supabase.from("pacientes").insert([
        {
          tenant_id: tu?.tenant_id ?? null,
          [profesionalObjetivo.columna]: profesionalObjetivo.id,
          nombres: nombresLimpios,
          apellidos: apellidosLimpios,
          nombre_completo: nombreCompleto,
          identificacion: identificacion.trim() || null,
          telefono: telefono.trim() || null,
          email: email.trim().toLowerCase() || null,
          fecha_nacimiento: fechaNacimiento
            ? formatearFechaYYYYMMDD(fechaNacimiento)
            : null,
          estado: "Activo",
        },
      ]);

      if (error) throw error;

      limpiarFormulario();
      setModalVisible(false);
      Alert.alert("Paciente registrado", `${nombreCompleto} fue añadido.`);
      cargarPacientes();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo guardar el paciente.";
      Alert.alert("Error al guardar", msg);
    } finally {
      setGuardando(false);
    }
  };

  const filteredPacientes = pacientes.filter((p) => {
    const term = searchQuery.trim().toLowerCase();
    if (!term) return true;
    const textoBuscable = [
      p.nombres,
      p.apellidos,
      p.nombre_completo,
      p.email,
      p.telefono,
      p.identificacion,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return textoBuscable.includes(term);
  });

  const renderPaciente = ({ item }: { item: Paciente }) => {
    const nombreCompleto =
      item.nombres || item.apellidos
        ? `${item.nombres || ""} ${item.apellidos || ""}`.trim()
        : item.nombre_completo || "Paciente";

    const iniciales =
      item.nombres && item.apellidos
        ? `${item.nombres.charAt(0)}${item.apellidos.charAt(0)}`.toUpperCase()
        : nombreCompleto.charAt(0).toUpperCase();

    const contacto = item.email || item.telefono || "Sin datos de contacto";

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.75}
        onPress={() =>
          navigation.navigate("DetallePaciente", {
            paciente: item,
            session: sessionActiva,
            userRole,
          })
        }
      >
        <View style={[styles.avatar, { backgroundColor: softBgColor }]}>
          <Text style={[styles.avatarText, { color: accentColor }]}>
            {iniciales}
          </Text>
        </View>

        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            {nombreCompleto}
          </Text>
          <View style={styles.contactRow}>
            <Ionicons
              name={item.email ? "mail-outline" : "call-outline"}
              size={13}
              color="#64748b"
            />
            <Text style={styles.contact} numberOfLines={1}>
              {contacto}
            </Text>
          </View>
          {item.identificacion ? (
            <Text style={styles.idText}>ID: {item.identificacion}</Text>
          ) : null}
        </View>

        <TouchableOpacity
          style={[styles.hcuQuickBtn, { backgroundColor: softBgColor }]}
          onPress={() =>
            navigation.navigate("HistoriaClinica", {
              paciente: item,
              session: sessionActiva,
              userRole,
            })
          }
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons
            name="document-text-outline"
            size={18}
            color={accentColor}
          />
        </TouchableOpacity>

        <Ionicons name="chevron-forward" size={20} color="#cbd5e1" />
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerTopRow}>
            <View>
              <Text style={styles.headerTitle}>Mis Pacientes</Text>
              <Text style={styles.headerSubtitle}>
                {esPlanBasico
                  ? `${pacientes.length} / ${LIMITE_ESENCIAL} • Plan ${planActual}`
                  : `${pacientes.length} activos • Plan ${planActual}`}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.addHeaderBtn, { backgroundColor: accentColor }]}
              onPress={abrirModalNuevo}
              activeOpacity={0.8}
            >
              <Ionicons name="add" size={20} color="#ffffff" />
              <Text style={styles.addHeaderBtnText}>Nuevo</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.searchBox}>
            <Ionicons name="search" size={20} color="#94a3b8" />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar por nombre, correo o cédula..."
              placeholderTextColor="#94a3b8"
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery("")}>
                <Ionicons name="close-circle" size={18} color="#94a3b8" />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={accentColor} />
          </View>
        ) : filteredPacientes.length === 0 ? (
          <View style={styles.centerBox}>
            <Ionicons name="people-outline" size={64} color="#cbd5e1" />
            <Text style={styles.emptyText}>
              {pacientes.length === 0
                ? "Aún no tienes pacientes registrados."
                : "No se encontraron pacientes con esa búsqueda."}
            </Text>
            {pacientes.length === 0 && (
              <TouchableOpacity
                style={[styles.emptyBtn, { backgroundColor: accentColor }]}
                onPress={abrirModalNuevo}
              >
                <Text style={styles.emptyBtnText}>
                  + Registrar primer paciente
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <FlatList
            data={filteredPacientes}
            keyExtractor={(item) => item.id}
            renderItem={renderPaciente}
            contentContainerStyle={styles.listContainer}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={accentColor}
              />
            }
          />
        )}

        {/* MODAL REGISTRAR NUEVO PACIENTE */}
        <Modal
          visible={modalVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.modalSheet}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Registrar Paciente</Text>
                <TouchableOpacity
                  onPress={() => setModalVisible(false)}
                  style={styles.modalCloseBtn}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.rowInputs}>
                  <View
                    style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}
                  >
                    <Text style={styles.label}>Nombres *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Ej. Ana"
                      placeholderTextColor="#94a3b8"
                      value={nombres}
                      onChangeText={setNombres}
                    />
                  </View>
                  <View style={[styles.inputGroup, { flex: 1, marginLeft: 8 }]}>
                    <Text style={styles.label}>Apellidos *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Ej. Gómez"
                      placeholderTextColor="#94a3b8"
                      value={apellidos}
                      onChangeText={setApellidos}
                    />
                  </View>
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Cédula / Pasaporte</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Ej. 1002345678"
                    placeholderTextColor="#94a3b8"
                    value={identificacion}
                    onChangeText={setIdentificacion}
                  />
                </View>

                <View style={styles.rowInputs}>
                  <View
                    style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}
                  >
                    <Text style={styles.label}>Teléfono</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="0991234567"
                      placeholderTextColor="#94a3b8"
                      keyboardType="phone-pad"
                      value={telefono}
                      onChangeText={setTelefono}
                    />
                  </View>
                  <View style={[styles.inputGroup, { flex: 1, marginLeft: 8 }]}>
                    <Text style={styles.label}>Nacimiento</Text>
                    <TouchableOpacity
                      style={styles.dateBtn}
                      onPress={() => setShowDatePicker(true)}
                    >
                      <Ionicons
                        name="calendar-outline"
                        size={18}
                        color={accentColor}
                      />
                      <Text
                        style={[
                          styles.dateBtnText,
                          !fechaNacimiento && { color: "#94a3b8" },
                        ]}
                      >
                        {fechaNacimiento
                          ? formatearFechaYYYYMMDD(fechaNacimiento)
                          : "Opcional"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {showDatePicker && (
                  <DateTimePicker
                    value={fechaNacimiento || new Date(1995, 0, 1)}
                    mode="date"
                    display="default"
                    maximumDate={new Date()}
                    onChange={(_event, selectedDate) => {
                      setShowDatePicker(Platform.OS === "ios");
                      if (selectedDate) setFechaNacimiento(selectedDate);
                    }}
                  />
                )}

                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Correo Electrónico</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="paciente@correo.com"
                    placeholderTextColor="#94a3b8"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />
                </View>

                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    { backgroundColor: accentColor },
                    guardando && { opacity: 0.6 },
                  ]}
                  onPress={guardarPaciente}
                  disabled={guardando}
                >
                  {guardando ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitBtnText}>Guardar Paciente</Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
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
    backgroundColor: "#ffffff",
    paddingTop: 16,
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  headerTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "900",
    color: "#0f172a",
  },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748b",
    marginTop: 2,
  },
  addHeaderBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  addHeaderBtnText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 15, color: "#0f172a" },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  emptyText: {
    marginTop: 16,
    fontSize: 16,
    color: "#94a3b8",
    fontWeight: "500",
    textAlign: "center",
  },
  emptyBtn: {
    marginTop: 20,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  emptyBtnText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800",
  },
  listContainer: { padding: 20, paddingBottom: 100 },
  card: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#e0e7ff",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },
  avatarText: { fontSize: 18, fontWeight: "800", color: "#4338ca" },
  info: { flex: 1, marginRight: 8 },
  name: { fontSize: 16, fontWeight: "700", color: "#0f172a", marginBottom: 4 },
  contactRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  contact: { fontSize: 13, color: "#64748b", fontWeight: "500", flex: 1 },
  idText: { fontSize: 11, color: "#94a3b8", fontWeight: "600", marginTop: 3 },
  hcuQuickBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 8,
  },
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
    maxHeight: "90%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  modalTitle: { fontSize: 22, fontWeight: "900", color: "#0f172a" },
  modalCloseBtn: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
  },
  rowInputs: { flexDirection: "row" },
  inputGroup: { marginBottom: 16 },
  label: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
    textTransform: "uppercase",
    marginBottom: 8,
  },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: "#0f172a",
  },
  dateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 13,
  },
  dateBtnText: { fontSize: 14, fontWeight: "600", color: "#0f172a" },
  submitBtn: {
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 8,
    marginBottom: 16,
  },
  submitBtnText: { color: "#ffffff", fontSize: 16, fontWeight: "800" },
});
