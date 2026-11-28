import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Linking,
  Platform,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";

interface DiaCalendario {
  dia: string;
  fecha: string;
  completo: string;
  dateObj: Date;
}

interface CitaAgenda {
  id: string;
  nombre_paciente?: string | null;
  paciente_correo?: string | null;
  paciente_telefono?: string | null;
  fecha: string;
  hora_inicio?: string | null;
  hora_fin?: string | null;
  modalidad?: string | null;
  estado?: string | null;
  meet_url?: string | null;
  enlace_reunion?: string | null;
}

interface AgendaScreenProps {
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

function formatFechaLocal(date: Date): string {
  const anio = date.getFullYear();
  const mes = String(date.getMonth() + 1).padStart(2, "0");
  const dia = String(date.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function construirDiaItem(date: Date): DiaCalendario {
  const nombreCorto = date
    .toLocaleDateString("es-ES", { weekday: "short" })
    .replace(".", "");
  const diaFormateado =
    nombreCorto.charAt(0).toUpperCase() + nombreCorto.slice(1, 3);

  return {
    dia: diaFormateado,
    fecha: String(date.getDate()),
    completo: formatFechaLocal(date),
    dateObj: new Date(date.getFullYear(), date.getMonth(), date.getDate()),
  };
}

function generarDiasDesde(fechaBase: Date, cantidad = 14): DiaCalendario[] {
  const dias: DiaCalendario[] = [];
  for (let i = 0; i < cantidad; i++) {
    const d = new Date(
      fechaBase.getFullYear(),
      fechaBase.getMonth(),
      fechaBase.getDate() + i,
    );
    dias.push(construirDiaItem(d));
  }
  return dias;
}

function obtenerMesYAnio(date: Date): string {
  const texto = date.toLocaleDateString("es-ES", {
    month: "long",
    year: "numeric",
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function obtenerEstiloEstado(estado?: string | null): {
  bg: string;
  text: string;
  label: string;
} {
  const e = (estado || "pendiente").toLowerCase();
  if (e === "completado" || e === "completed") {
    return { bg: "#dcfce7", text: "#166534", label: "Completada" };
  }
  if (e === "confirmed" || e === "confirmada") {
    return { bg: "#dbeafe", text: "#1d4ed8", label: "Confirmada" };
  }
  if (e === "cancelled" || e === "cancelada") {
    return { bg: "#fee2e2", text: "#991b1b", label: "Cancelada" };
  }
  return { bg: "#fef3c7", text: "#92400e", label: "Pendiente" };
}

export default function AgendaScreen({ route, navigation }: AgendaScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const accentColor = getRoleAccent(userRole);
  const softBgColor = getRoleSoftBg(userRole);

  const isFocused = useIsFocused();

  const [sessionActiva, setSessionActiva] = useState<Session | null>(
    sessionParam,
  );
  const [fechaBaseLista, setFechaBaseLista] = useState<Date>(new Date());
  const diasSemana = useMemo(
    () => generarDiasDesde(fechaBaseLista, 14),
    [fechaBaseLista],
  );
  const [diaActivo, setDiaActivo] = useState<DiaCalendario>(() =>
    construirDiaItem(new Date()),
  );
  const [showDatePicker, setShowDatePicker] = useState(false);

  const [citas, setCitas] = useState<CitaAgenda[]>([]);
  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [esConsultorioMedico, setEsConsultorioMedico] = useState(
    userRole === "medico",
  );

  const cargarCitasReales = useCallback(
    async (fechaBuscar: string) => {
      try {
        let currentSession = sessionParam;
        if (!currentSession?.user?.id) {
          const { data } = await supabase.auth.getSession();
          currentSession = data.session;
        }

        if (!currentSession?.user?.id) {
          setCitas([]);
          return;
        }

        setSessionActiva(currentSession);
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

        setEsConsultorioMedico(columna === "medico_id");

        const { data, error } = await supabase
          .from("citas")
          .select("*")
          .eq(columna, ownerId)
          .eq("fecha", fechaBuscar)
          .order("hora_inicio", { ascending: true });

        if (error) {
          console.error("Error al cargar citas:", error.message);
        } else {
          setCitas((data as CitaAgenda[]) || []);
        }
      } catch (error) {
        console.error("Error al cargar citas:", error);
      } finally {
        setCargando(false);
        setRefreshing(false);
      }
    },
    [sessionParam, userRole],
  );

  useEffect(() => {
    if (isFocused) {
      setCargando(true);
      cargarCitasReales(diaActivo.completo);
    }
  }, [isFocused, diaActivo.completo, cargarCitasReales]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarCitasReales(diaActivo.completo);
  };

  const formatHora = (horaFull?: string | null) => {
    if (!horaFull) return "00:00";
    return horaFull.substring(0, 5);
  };

  const actualizarEstado = async (citaId: string, nuevoEstado: string) => {
    try {
      const { error } = await supabase
        .from("citas")
        .update({ estado: nuevoEstado })
        .eq("id", citaId);
      if (error) throw error;
      cargarCitasReales(diaActivo.completo);
    } catch (err: unknown) {
      Alert.alert(
        "Error",
        err instanceof Error
          ? err.message
          : "No se pudo actualizar el estado de la cita.",
      );
    }
  };

  const eliminarCita = async (citaId: string) => {
    Alert.alert(
      "Eliminar Cita",
      "¿Estás seguro de eliminar permanentemente esta cita?",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: async () => {
            try {
              const { error } = await supabase
                .from("citas")
                .delete()
                .eq("id", citaId);
              if (error) throw error;
              cargarCitasReales(diaActivo.completo);
            } catch (err: unknown) {
              Alert.alert(
                "Error",
                err instanceof Error
                  ? err.message
                  : "No se pudo eliminar la cita.",
              );
            }
          },
        },
      ],
    );
  };

  const abrirAccionesCita = (cita: CitaAgenda) => {
    const enlace = cita.meet_url || cita.enlace_reunion;
    const telefonoLimpio = (cita.paciente_telefono || "").replace(/\D/g, "");

    const botones: {
      text: string;
      style?: "default" | "cancel" | "destructive";
      onPress?: () => void;
    }[] = [
      {
        text: "Confirmar",
        onPress: () => actualizarEstado(cita.id, "confirmed"),
      },
      {
        text: "Marcar Completada",
        onPress: () => actualizarEstado(cita.id, "completado"),
      },
      {
        text: "Cancelar Cita",
        onPress: () => actualizarEstado(cita.id, "cancelled"),
      },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: () => eliminarCita(cita.id),
      },
      { text: "Cerrar", style: "cancel" },
    ];

    if (telefonoLimpio) {
      botones.unshift({
        text: "WhatsApp al paciente",
        onPress: () => {
          const url = `https://wa.me/${telefonoLimpio}`;
          Linking.openURL(url).catch(() =>
            Alert.alert("Error", "No se pudo abrir WhatsApp."),
          );
        },
      });
    }

    if (enlace) {
      botones.unshift({
        text: "Abrir Teleconsulta",
        onPress: () =>
          Linking.openURL(enlace).catch(() =>
            Alert.alert("Error", "No se pudo abrir el enlace de teleconsulta."),
          ),
      });
    }

    Alert.alert(
      cita.nombre_paciente || "Paciente",
      `${formatHora(cita.hora_inicio)} - ${formatHora(cita.hora_fin)} • ${cita.modalidad || "Virtual"}`,
      botones,
    );
  };

  const handleSignOut = () => {
    Alert.alert("Cerrar Sesión", "¿Deseas salir de Clinesfera?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Sí, salir",
        style: "destructive",
        onPress: async () => {
          await supabase.auth.signOut();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.container}>
        {/* HEADER */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Mi Agenda</Text>
            <Text style={styles.headerSubtitle}>
              {obtenerMesYAnio(diaActivo.dateObj)}
            </Text>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.headerButton}
              onPress={() => setShowDatePicker(true)}
              activeOpacity={0.7}
            >
              <Ionicons name="calendar-outline" size={20} color={accentColor} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.headerButton,
                { backgroundColor: accentColor, borderColor: accentColor },
              ]}
              onPress={() =>
                navigation.navigate("NuevaCita", {
                  session: sessionActiva,
                  userRole,
                })
              }
              activeOpacity={0.8}
            >
              <Ionicons name="add" size={22} color="#ffffff" />
            </TouchableOpacity>

            {userRole === "secretaria" && (
              <TouchableOpacity
                style={styles.logoutBtn}
                onPress={handleSignOut}
                activeOpacity={0.7}
              >
                <Ionicons name="power-outline" size={20} color="#ef4444" />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {showDatePicker && (
          <DateTimePicker
            value={diaActivo.dateObj}
            mode="date"
            display="default"
            onChange={(_event, selectedDate) => {
              setShowDatePicker(Platform.OS === "ios");
              if (selectedDate) {
                const seleccionado = construirDiaItem(selectedDate);
                setFechaBaseLista(seleccionado.dateObj);
                setDiaActivo(seleccionado);
              }
            }}
          />
        )}

        {/* SELECTOR DE DÍAS HORIZONTAL */}
        <View style={styles.daysContainer}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.daysScroll}
          >
            {diasSemana.map((item) => {
              const isSelected = item.completo === diaActivo.completo;
              return (
                <TouchableOpacity
                  key={item.completo}
                  style={[
                    styles.dayCard,
                    isSelected && {
                      backgroundColor: accentColor,
                      borderColor: accentColor,
                    },
                  ]}
                  onPress={() => setDiaActivo(item)}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[styles.dayName, isSelected && styles.dayTextActive]}
                  >
                    {item.dia}
                  </Text>
                  <Text
                    style={[
                      styles.dayNumber,
                      isSelected && styles.dayTextActive,
                    ]}
                  >
                    {item.fecha}
                  </Text>
                  {isSelected && <View style={styles.activeDot} />}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* LISTA DE CITAS (TIMELINE) */}
        <ScrollView
          style={styles.appointmentsContainer}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={accentColor}
            />
          }
        >
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>
              Citas Programadas ({citas.length})
            </Text>
            <Text style={styles.selectedDateBadge}>{diaActivo.completo}</Text>
          </View>

          {cargando ? (
            <ActivityIndicator
              size="large"
              color={accentColor}
              style={{ marginTop: 48 }}
            />
          ) : citas.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons
                name="calendar-clear-outline"
                size={52}
                color="#cbd5e1"
              />
              <Text style={styles.emptyTitle}>Sin citas este día</Text>
              <Text style={styles.emptySubtitle}>
                No hay sesiones programadas para el {diaActivo.completo}.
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
                <Text style={styles.emptyBtnText}>+ Agendar Cita</Text>
              </TouchableOpacity>
            </View>
          ) : (
            citas.map((cita) => {
              const badge = obtenerEstiloEstado(cita.estado);
              const modalidadTexto = cita.modalidad || "Virtual";
              const esVirtual =
                modalidadTexto.toLowerCase().includes("virtual") ||
                modalidadTexto.toLowerCase().includes("online");
              const enlace = cita.meet_url || cita.enlace_reunion;

              return (
                <View key={cita.id} style={styles.appointmentCard}>
                  {/* Columna de tiempo (Timeline) */}
                  <View style={styles.timeColumn}>
                    <Text style={[styles.timeText, { color: accentColor }]}>
                      {formatHora(cita.hora_inicio)}
                    </Text>
                    {cita.hora_fin ? (
                      <Text style={styles.timeEndText}>
                        {formatHora(cita.hora_fin)}
                      </Text>
                    ) : null}
                    <View style={styles.timeLine} />
                  </View>

                  {/* Tarjeta de la Cita */}
                  <TouchableOpacity
                    style={styles.cardContent}
                    activeOpacity={0.78}
                    onPress={() => abrirAccionesCita(cita)}
                  >
                    <View style={styles.cardHeader}>
                      <Text style={styles.patientName} numberOfLines={1}>
                        {cita.nombre_paciente || "Paciente"}
                      </Text>
                      <View
                        style={[
                          styles.statusBadge,
                          { backgroundColor: badge.bg },
                        ]}
                      >
                        <Text
                          style={[styles.statusText, { color: badge.text }]}
                        >
                          {badge.label}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.therapyType} numberOfLines={1}>
                      {esConsultorioMedico
                        ? "Consulta Médica"
                        : "Sesión Psicológica"}
                      {cita.paciente_correo ? ` • ${cita.paciente_correo}` : ""}
                    </Text>

                    <View style={styles.cardFooter}>
                      <View
                        style={[
                          styles.modalityContainer,
                          { backgroundColor: softBgColor },
                        ]}
                      >
                        <Ionicons
                          name={
                            esVirtual ? "videocam-outline" : "business-outline"
                          }
                          size={15}
                          color={accentColor}
                        />
                        <Text
                          style={[styles.modalityText, { color: accentColor }]}
                        >
                          {modalidadTexto}
                        </Text>
                      </View>

                      <View style={styles.footerRight}>
                        {enlace ? (
                          <TouchableOpacity
                            style={[
                              styles.meetPill,
                              { borderColor: accentColor },
                            ]}
                            onPress={() =>
                              Linking.openURL(enlace).catch(() =>
                                Alert.alert(
                                  "Error",
                                  "No se pudo abrir la videollamada.",
                                ),
                              )
                            }
                          >
                            <Ionicons
                              name="videocam"
                              size={13}
                              color={accentColor}
                            />
                            <Text
                              style={[
                                styles.meetPillText,
                                { color: accentColor },
                              ]}
                            >
                              Unirse
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                        <Ionicons
                          name="chevron-forward"
                          size={19}
                          color="#94a3b8"
                        />
                      </View>
                    </View>
                  </TouchableOpacity>
                </View>
              );
            })
          )}

          <View style={styles.bottomSpacer} />
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "900",
    color: "#0f172a",
  },
  headerSubtitle: {
    fontSize: 14,
    color: "#64748b",
    fontWeight: "600",
    marginTop: 2,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  headerButton: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#f8fafc",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  logoutBtn: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#fef2f2",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#fee2e2",
  },
  daysContainer: {
    backgroundColor: "#ffffff",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  daysScroll: {
    paddingHorizontal: 20,
    gap: 10,
  },
  dayCard: {
    width: 60,
    height: 78,
    borderRadius: 16,
    backgroundColor: "#f8fafc",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  dayName: {
    fontSize: 12,
    color: "#64748b",
    marginBottom: 4,
    fontWeight: "600",
    textTransform: "capitalize",
  },
  dayNumber: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0f172a",
  },
  dayTextActive: {
    color: "#ffffff",
  },
  activeDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: "#ffffff",
    position: "absolute",
    bottom: 7,
  },
  appointmentsContainer: {
    flex: 1,
    paddingHorizontal: 20,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 18,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0f172a",
  },
  selectedDateBadge: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748b",
    backgroundColor: "#e2e8f0",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 32,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginTop: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#334155",
    marginTop: 12,
  },
  emptySubtitle: {
    fontSize: 13,
    color: "#94a3b8",
    textAlign: "center",
    marginTop: 4,
  },
  emptyBtn: {
    marginTop: 18,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  emptyBtnText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800",
  },
  appointmentCard: {
    flexDirection: "row",
    marginBottom: 14,
  },
  timeColumn: {
    width: 54,
    alignItems: "center",
    marginRight: 10,
  },
  timeText: {
    fontSize: 14,
    fontWeight: "800",
    marginTop: 4,
  },
  timeEndText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#94a3b8",
    marginBottom: 8,
  },
  timeLine: {
    width: 2,
    flex: 1,
    backgroundColor: "#e2e8f0",
    borderRadius: 1,
  },
  cardContent: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#f1f5f9",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  patientName: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0f172a",
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    marginLeft: 8,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  therapyType: {
    fontSize: 13,
    color: "#64748b",
    marginBottom: 14,
    fontWeight: "500",
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingTop: 12,
  },
  modalityContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    gap: 5,
  },
  modalityText: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  footerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  meetPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  meetPillText: {
    fontSize: 11,
    fontWeight: "800",
  },
  bottomSpacer: {
    height: 40,
  },
});
