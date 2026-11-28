import React, { useState, useEffect, useCallback } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  Alert,
  StatusBar,
  Linking,
  Modal,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";

interface Cita {
  id: string;
  nombre_paciente: string;
  fecha: string;
  hora_inicio?: string | null;
  hora_fin?: string | null;
  modalidad?: string | null;
  estado?: string | null;
  meet_url?: string | null;
  enlace_reunion?: string | null;
}

interface ModuloGestion {
  screen: string;
  titulo: string;
  subtitulo: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconBg: string;
  iconColor: string;
}

interface DashboardScreenProps {
  route: {
    name?: string;
    params?: {
      session?: Session | null;
      userRole?: RolUsuario | null;
    };
  };
  navigation: {
    navigate: (screen: string, params?: Record<string, unknown>) => void;
  };
}

function obtenerFechaLocalYYYYMMDD(): string {
  const ahora = new Date();
  const anio = ahora.getFullYear();
  const mes = String(ahora.getMonth() + 1).padStart(2, "0");
  const dia = String(ahora.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function obtenerEstiloEstado(estado?: string | null): {
  bg: string;
  text: string;
  label: string;
} {
  const normalizado = (estado || "pendiente").toLowerCase();
  if (
    normalizado === "confirmed" ||
    normalizado === "confirmada" ||
    normalizado === "completado" ||
    normalizado === "completed"
  ) {
    return {
      bg: "#dcfce7",
      text: "#166534",
      label:
        normalizado === "completado" || normalizado === "completed"
          ? "Completada"
          : "Confirmada",
    };
  }
  if (normalizado === "cancelled" || normalizado === "cancelada") {
    return { bg: "#fee2e2", text: "#991b1b", label: "Cancelada" };
  }
  return { bg: "#fef3c7", text: "#92400e", label: "Pendiente" };
}

export default function DashboardScreen({
  route,
  navigation,
}: DashboardScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const isMedico = userRole === "medico";
  const roleColumn = isMedico ? "medico_id" : "psicologo_id";
  const accentColor = isMedico ? "#0d9488" : "#4f46e5";
  const softBgColor = isMedico ? "#ccfbf1" : "#e0e7ff";

  const isFocused = useIsFocused();
  const [sessionActiva, setSessionActiva] = useState<Session | null>(
    sessionParam,
  );
  const [nombreProfesional, setNombreProfesional] = useState(
    isMedico ? "Doctor" : "Especialista",
  );
  const [citas, setCitas] = useState<Cita[]>([]);
  const [totalPacientes, setTotalPacientes] = useState(0);
  const [pagosEnRevision, setPagosEnRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modalGestionVisible, setModalGestionVisible] = useState(false);

  const hoy = obtenerFechaLocalYYYYMMDD();

  const modulosGestion: ModuloGestion[] = [
    {
      screen: "CopilotoIA",
      titulo: "Copiloto IA",
      subtitulo: "Notas SOAP y apoyo clínico",
      icon: "sparkles",
      iconBg: "#f3e8ff",
      iconColor: "#7c3aed",
    },
    {
      screen: "ConfigBancaria",
      titulo: "Cuenta Bancaria",
      subtitulo: "Datos de transferencia directa",
      icon: "card-outline",
      iconBg: "#dbeafe",
      iconColor: "#2563eb",
    },
    {
      screen: "FacturacionSRI",
      titulo: "Facturación SRI",
      subtitulo: "Perfil RUC y comprobantes RIDE",
      icon: "receipt-outline",
      iconBg: "#dcfce7",
      iconColor: "#16a34a",
    },
    {
      screen: "Equipo",
      titulo: "Mi Equipo",
      subtitulo: "Secretarias y accesos",
      icon: "people-circle-outline",
      iconBg: "#e0f2fe",
      iconColor: "#0284c7",
    },
    {
      screen: "Consentimientos",
      titulo: "Consentimientos",
      subtitulo: "Plantillas legales y firmas",
      icon: "shield-checkmark-outline",
      iconBg: "#fef3c7",
      iconColor: "#d97706",
    },
    {
      screen: "ConstructorHistorias",
      titulo: "Fichas Dinámicas",
      subtitulo: "Formularios pre-consulta",
      icon: "construct-outline",
      iconBg: softBgColor,
      iconColor: accentColor,
    },
  ];

  const cargarDashboard = useCallback(async () => {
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
      const tablaPerfil = isMedico ? "perfil_medico" : "perfil_psicologo";

      const [resCitas, resPerfil, resPacientes, resRecaudacion] =
        await Promise.all([
          supabase
            .from("citas")
            .select("*")
            .eq(roleColumn, userId)
            .eq("fecha", hoy)
            .order("hora_inicio", { ascending: true }),
          supabase
            .from(tablaPerfil)
            .select("nombres, apellidos")
            .eq(roleColumn, userId)
            .maybeSingle(),
          supabase
            .from("pacientes")
            .select("id", { count: "exact", head: true })
            .eq(roleColumn, userId),
          supabase
            .from("recaudacion_pacientes")
            .select("id", { count: "exact", head: true })
            .eq(roleColumn, userId)
            .eq("estado_pago", "en_revision"),
        ]);

      if (!resCitas.error && resCitas.data) {
        setCitas(resCitas.data as Cita[]);
      }

      if (resPerfil.data?.nombres) {
        const primerNombre = resPerfil.data.nombres.trim().split(" ")[0];
        setNombreProfesional(isMedico ? `Dr. ${primerNombre}` : primerNombre);
      }

      if (typeof resPacientes.count === "number") {
        setTotalPacientes(resPacientes.count);
      }

      if (typeof resRecaudacion.count === "number") {
        setPagosEnRevision(resRecaudacion.count);
      }
    } catch (error) {
      console.error("Error cargando dashboard:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [sessionParam, isMedico, roleColumn, hoy]);

  useEffect(() => {
    if (isFocused) {
      cargarDashboard();
    }
  }, [isFocused, cargarDashboard]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarDashboard();
  };

  const actualizarEstadoCita = async (citaId: string, nuevoEstado: string) => {
    try {
      const { error } = await supabase
        .from("citas")
        .update({ estado: nuevoEstado })
        .eq("id", citaId);

      if (error) throw error;
      cargarDashboard();
    } catch (err: unknown) {
      Alert.alert(
        "Error",
        err instanceof Error
          ? err.message
          : "No se pudo actualizar el estado de la cita.",
      );
    }
  };

  const manejarToqueCita = (cita: Cita) => {
    const enlace = cita.meet_url || cita.enlace_reunion;
    const opciones: {
      text: string;
      style?: "default" | "cancel" | "destructive";
      onPress?: () => void;
    }[] = [
      {
        text: "Confirmar cita",
        onPress: () => actualizarEstadoCita(cita.id, "confirmed"),
      },
      {
        text: "Marcar completada",
        onPress: () => actualizarEstadoCita(cita.id, "completado"),
      },
      {
        text: "Cancelar cita",
        style: "destructive",
        onPress: () => actualizarEstadoCita(cita.id, "cancelled"),
      },
      { text: "Cerrar", style: "cancel" },
    ];

    if (enlace) {
      opciones.unshift({
        text: "Abrir teleconsulta",
        onPress: () =>
          Linking.openURL(enlace).catch(() =>
            Alert.alert("Error", "No se pudo abrir el enlace de la reunión."),
          ),
      });
    }

    Alert.alert(
      cita.nombre_paciente || "Detalle de cita",
      `${(cita.hora_inicio || "00:00").slice(0, 5)} • ${cita.modalidad || "Online"}`,
      opciones,
    );
  };

  const handleSignOut = () => {
    Alert.alert(
      "Cerrar Sesión",
      "¿Estás seguro de que deseas salir de Clinesfera?",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Sí, salir",
          style: "destructive",
          onPress: async () => {
            try {
              await supabase.auth.signOut();
            } catch (error) {
              console.error("Error al cerrar sesión:", error);
              Alert.alert("Error", "No se pudo cerrar la sesión.");
            }
          },
        },
      ],
    );
  };

  const abrirHerramienta = (screen: string) => {
    setModalGestionVisible(false);
    navigation.navigate(screen, {
      session: sessionActiva,
      userRole,
    });
  };

  const renderCita = ({ item }: { item: Cita }) => {
    const badge = obtenerEstiloEstado(item.estado);
    const modalidadTexto = item.modalidad || "Online";
    const esVirtual =
      modalidadTexto.toLowerCase().includes("virtual") ||
      modalidadTexto.toLowerCase().includes("online");
    const enlace = item.meet_url || item.enlace_reunion;

    return (
      <TouchableOpacity
        style={styles.citaCard}
        activeOpacity={0.75}
        onPress={() => manejarToqueCita(item)}
      >
        <View style={styles.citaTime}>
          <Text style={[styles.horaText, { color: accentColor }]}>
            {(item.hora_inicio || "00:00").slice(0, 5)}
          </Text>
          {item.hora_fin ? (
            <Text style={styles.horaFinText}>{item.hora_fin.slice(0, 5)}</Text>
          ) : null}
        </View>

        <View style={styles.citaContent}>
          <Text style={styles.pacienteText} numberOfLines={1}>
            {item.nombre_paciente || "Paciente"}
          </Text>
          <View style={styles.modalidadRow}>
            <Ionicons
              name={esVirtual ? "videocam-outline" : "business-outline"}
              size={14}
              color="#64748b"
            />
            <Text style={styles.modalidadText}>{modalidadTexto}</Text>
            {enlace ? (
              <Ionicons
                name="link-outline"
                size={14}
                color={accentColor}
                style={{ marginLeft: 4 }}
              />
            ) : null}
          </View>
        </View>

        <View style={[styles.citaStatus, { backgroundColor: badge.bg }]}>
          <Text style={[styles.statusText, { color: badge.text }]}>
            {badge.label}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <View style={styles.rolePillRow}>
              <View style={[styles.rolePill, { backgroundColor: softBgColor }]}>
                <Text style={[styles.rolePillText, { color: accentColor }]}>
                  {isMedico ? "PORTAL MÉDICO" : "PORTAL PSICOLOGÍA"}
                </Text>
              </View>
            </View>
            <Text style={styles.greeting} numberOfLines={1}>
              ¡Hola, {nombreProfesional}!
            </Text>
            <Text style={styles.dateText}>Agenda de hoy • {hoy}</Text>
          </View>
          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={handleSignOut}
            activeOpacity={0.7}
          >
            <Ionicons name="power-outline" size={22} color="#ef4444" />
          </TouchableOpacity>
        </View>

        {/* RESUMEN RÁPIDO */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={[styles.statNumber, { color: accentColor }]}>
              {citas.length}
            </Text>
            <Text style={styles.statLabel}>Citas hoy</Text>
          </View>
          <TouchableOpacity
            style={styles.statCard}
            activeOpacity={0.75}
            onPress={() => navigation.navigate("Pacientes")}
          >
            <Text style={styles.statNumber}>{totalPacientes}</Text>
            <Text style={styles.statLabel}>Pacientes</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.statCard}
            activeOpacity={0.75}
            onPress={() => navigation.navigate("Finanzas")}
          >
            <Text
              style={[
                styles.statNumber,
                pagosEnRevision > 0 && { color: "#d97706" },
              ]}
            >
              {pagosEnRevision}
            </Text>
            <Text style={styles.statLabel}>Por revisar</Text>
          </TouchableOpacity>
        </View>

        {/* HERRAMIENTAS PROFESIONALES Y GESTIÓN AVANZADA */}
        <View style={styles.toolsRow}>
          <TouchableOpacity
            style={styles.toolBtn}
            activeOpacity={0.75}
            onPress={() => abrirHerramienta("PerfilProfesional")}
          >
            <View
              style={[styles.toolIconBox, { backgroundColor: softBgColor }]}
            >
              <Ionicons
                name="person-circle-outline"
                size={20}
                color={accentColor}
              />
            </View>
            <Text style={styles.toolLabel} numberOfLines={1}>
              Mi Perfil
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolBtn}
            activeOpacity={0.75}
            onPress={() => abrirHerramienta("Notas")}
          >
            <View style={[styles.toolIconBox, { backgroundColor: "#fef3c7" }]}>
              <Ionicons
                name="document-text-outline"
                size={20}
                color="#d97706"
              />
            </View>
            <Text style={styles.toolLabel} numberOfLines={1}>
              Notas
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolBtn}
            activeOpacity={0.75}
            onPress={() => abrirHerramienta("CertificadosRecetas")}
          >
            <View style={[styles.toolIconBox, { backgroundColor: "#dcfce7" }]}>
              <Ionicons
                name={isMedico ? "medkit-outline" : "ribbon-outline"}
                size={20}
                color="#16a34a"
              />
            </View>
            <Text style={styles.toolLabel} numberOfLines={1}>
              {isMedico ? "Recetas" : "Certific."}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolBtn}
            activeOpacity={0.75}
            onPress={() => setModalGestionVisible(true)}
          >
            <View style={[styles.toolIconBox, { backgroundColor: "#f3e8ff" }]}>
              <Ionicons name="grid-outline" size={19} color="#7c3aed" />
            </View>
            <Text style={styles.toolLabel} numberOfLines={1}>
              Gestión
            </Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={accentColor} />
          </View>
        ) : citas.length === 0 ? (
          <View style={styles.centerBox}>
            <Ionicons name="calendar-clear-outline" size={64} color="#cbd5e1" />
            <Text style={styles.emptyText}>
              No tienes citas programadas para hoy.
            </Text>
            <TouchableOpacity
              style={[styles.emptyBtn, { backgroundColor: accentColor }]}
              onPress={() =>
                navigation.navigate("NuevaCita", {
                  session: sessionActiva,
                  userRole,
                })
              }
            >
              <Text style={styles.emptyBtnText}>+ Agendar primera cita</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={citas}
            keyExtractor={(item) => item.id}
            renderItem={renderCita}
            contentContainerStyle={{ paddingBottom: 130, paddingTop: 4 }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={accentColor}
              />
            }
          />
        )}

        <TouchableOpacity
          style={[
            styles.fab,
            { backgroundColor: accentColor, shadowColor: accentColor },
          ]}
          onPress={() => {
            if (!sessionActiva) {
              Alert.alert(
                "Sesión no disponible",
                "Vuelve a iniciar sesión para agendar una cita.",
              );
              return;
            }
            navigation.navigate("NuevaCita", {
              session: sessionActiva,
              userRole,
            });
          }}
          activeOpacity={0.85}
        >
          <Ionicons name="add" size={32} color="#ffffff" />
        </TouchableOpacity>

        {/* MODAL MENÚ DE GESTIÓN AVANZADA (BLOQUE 3) */}
        <Modal
          visible={modalGestionVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setModalGestionVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>Gestión del Consultorio</Text>
                  <Text style={styles.modalSub}>
                    Herramientas avanzadas y automatización
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalGestionVisible(false)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={styles.gestionGrid}>
                  {modulosGestion.map((mod) => (
                    <TouchableOpacity
                      key={mod.screen}
                      style={styles.gestionCard}
                      activeOpacity={0.8}
                      onPress={() => abrirHerramienta(mod.screen)}
                    >
                      <View
                        style={[
                          styles.gestionIconBox,
                          { backgroundColor: mod.iconBg },
                        ]}
                      >
                        <Ionicons
                          name={mod.icon}
                          size={22}
                          color={mod.iconColor}
                        />
                      </View>
                      <Text style={styles.gestionCardTitle} numberOfLines={1}>
                        {mod.titulo}
                      </Text>
                      <Text style={styles.gestionCardSub} numberOfLines={2}>
                        {mod.subtitulo}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  container: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 18,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  rolePillRow: {
    flexDirection: "row",
    marginBottom: 6,
  },
  rolePill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  rolePillText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  greeting: { fontSize: 24, fontWeight: "900", color: "#0f172a" },
  dateText: { fontSize: 14, color: "#64748b", fontWeight: "500", marginTop: 4 },
  logoutBtn: {
    padding: 10,
    backgroundColor: "#fef2f2",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#fee2e2",
    shadowColor: "#ef4444",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
    marginLeft: 12,
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  statCard: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#f1f5f9",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  statNumber: {
    fontSize: 22,
    fontWeight: "900",
    color: "#0f172a",
  },
  statLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
    marginTop: 2,
  },
  toolsRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 10,
  },
  toolBtn: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 5,
  },
  toolIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  toolLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#334155",
  },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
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
  citaCard: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    marginHorizontal: 20,
    marginTop: 12,
    borderRadius: 16,
    padding: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    alignItems: "center",
  },
  citaTime: {
    borderRightWidth: 1,
    borderRightColor: "#f1f5f9",
    paddingRight: 14,
    marginRight: 14,
    alignItems: "center",
  },
  horaText: { fontSize: 16, fontWeight: "800", color: "#4f46e5" },
  horaFinText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#94a3b8",
    marginTop: 2,
  },
  citaContent: { flex: 1 },
  pacienteText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0f172a",
    marginBottom: 4,
  },
  modalidadRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  modalidadText: { fontSize: 13, color: "#64748b", fontWeight: "500" },
  citaStatus: {
    backgroundColor: "#dcfce7",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    marginLeft: 8,
  },
  statusText: {
    color: "#166534",
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  fab: {
    position: "absolute",
    bottom: 24,
    right: 24,
    backgroundColor: "#4f46e5",
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#4f46e5",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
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
    padding: 22,
    maxHeight: "78%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 18,
  },
  modalTitle: { fontSize: 20, fontWeight: "900", color: "#0f172a" },
  modalSub: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#64748b",
    marginTop: 2,
  },
  modalCloseBtn: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
  },
  gestionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 12,
    paddingBottom: 16,
  },
  gestionCard: {
    width: "48%",
    backgroundColor: "#f8fafc",
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  gestionIconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 10,
  },
  gestionCardTitle: {
    fontSize: 14,
    fontWeight: "900",
    color: "#0f172a",
  },
  gestionCardSub: {
    fontSize: 11.5,
    color: "#64748b",
    marginTop: 3,
    lineHeight: 16,
  },
});
