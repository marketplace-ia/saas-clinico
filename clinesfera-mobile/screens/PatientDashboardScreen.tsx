import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Linking,
  Alert,
  RefreshControl,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

interface PerfilPacienteRow {
  id: number;
  correo: string;
  nombre?: string | null;
  telefono?: string | null;
  contacto_emergencia?: string | null;
  identificacion?: string | null;
}

interface CitaPaciente {
  id: string;
  psicologo_id?: string | null;
  medico_id?: string | null;
  fecha: string;
  hora_inicio?: string | null;
  hora_fin?: string | null;
  modalidad?: string | null;
  estado?: string | null;
  meet_url?: string | null;
  enlace_reunion?: string | null;
  profesional_nombre?: string;
  profesional_especialidad?: string;
}

interface PagoPaciente {
  id: string;
  referencia_unica?: string | null;
  metodo_pago?: string | null;
  monto?: number | null;
  estado?: string | null;
  fecha_creacion?: string | null;
}

interface EspecialistaPublico {
  id: string;
  rol: "medico" | "psicologo";
  nombre: string;
  especialidad: string;
  ciudad: string;
  precio: number;
  color: string;
}

interface EntradaDiario {
  id: string;
  fecha: string;
  animo: string;
  texto: string;
}

interface PatientDashboardScreenProps {
  route?: {
    params?: {
      session?: Session | null;
    };
  };
  navigation: {
    navigate: (screen: string, params?: Record<string, unknown>) => void;
  };
}

type ModalActivo =
  | "agendar"
  | "diario"
  | "historial"
  | "pagos"
  | "perfil"
  | null;

const ACCENT_COLOR = "#7c3aed";
const SOFT_BG = "#ede9fe";

const TIPS_BIENESTAR = [
  "Tómate 5 minutos hoy para respirar profundamente: inhala en 4 segundos, sostén por 4 y exhala en 6. Esto ayuda a regular tu sistema nervioso.",
  "Anota 3 cosas concretas que agradeces o lograste hoy, por pequeñas que parezcan. Entrena a tu mente a reconocer avances reales.",
  "Antes de tu próxima consulta, escribe en tu diario las preguntas o síntomas que quieras conversar con tu especialista.",
  "Hacer una pausa de 2 minutos sin pantallas cada hora reduce la fatiga mental y mejora la calidad de tu descanso nocturno.",
];

const ESTADOS_ANIMO = [
  { key: "Genial", emoji: "😊" },
  { key: "Tranquilo", emoji: "😌" },
  { key: "Cansado", emoji: "😴" },
  { key: "Ansioso", emoji: "😟" },
  { key: "Triste", emoji: "😔" },
];

function obtenerFechaLocalYYYYMMDD(): string {
  const ahora = new Date();
  const anio = ahora.getFullYear();
  const mes = String(ahora.getMonth() + 1).padStart(2, "0");
  const dia = String(ahora.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function formatearFechaBonita(fechaStr?: string | null): string {
  if (!fechaStr) return "Sin fecha";
  const partes = fechaStr.split("-");
  if (partes.length === 3) {
    const d = new Date(
      Number(partes[0]),
      Number(partes[1]) - 1,
      Number(partes[2]),
    );
    if (!Number.isNaN(d.getTime())) {
      const texto = d.toLocaleDateString("es-ES", {
        weekday: "long",
        day: "numeric",
        month: "long",
      });
      return texto.charAt(0).toUpperCase() + texto.slice(1);
    }
  }
  const d = new Date(fechaStr);
  if (Number.isNaN(d.getTime())) return fechaStr;
  return d.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function obtenerBadgeEstado(estado?: string | null): {
  bg: string;
  text: string;
  label: string;
} {
  const e = (estado || "pendiente").toLowerCase();
  if (
    e === "confirmed" ||
    e === "confirmada" ||
    e === "completado" ||
    e === "aprobado" ||
    e === "confirmado"
  ) {
    return { bg: "#dcfce7", text: "#166534", label: e.replace(/_/g, " ") };
  }
  if (e === "cancelled" || e === "cancelada" || e === "rechazado") {
    return { bg: "#fee2e2", text: "#991b1b", label: e.replace(/_/g, " ") };
  }
  return { bg: "#fef3c7", text: "#92400e", label: e.replace(/_/g, " ") };
}

export default function PatientDashboardScreen({
  route,
  navigation,
}: PatientDashboardScreenProps) {
  const sessionParam = route?.params?.session ?? null;
  const isFocused = useIsFocused();

  const [userId, setUserId] = useState<string | null>(
    sessionParam?.user?.id ?? null,
  );
  const [userName, setUserName] = useState("Paciente");
  const [perfilRow, setPerfilRow] = useState<PerfilPacienteRow | null>(null);
  const [citas, setCitas] = useState<CitaPaciente[]>([]);
  const [proximaCita, setProximaCita] = useState<CitaPaciente | null>(null);
  const [pagos, setPagos] = useState<PagoPaciente[]>([]);
  const [especialistas, setEspecialistas] = useState<EspecialistaPublico[]>([]);

  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modalActivo, setModalActivo] = useState<ModalActivo>(null);
  const [tipIndex, setTipIndex] = useState(
    () => new Date().getDate() % TIPS_BIENESTAR.length,
  );

  // Estado del Diario Terapéutico (AsyncStorage local)
  const [entradasDiario, setEntradasDiario] = useState<EntradaDiario[]>([]);
  const [animoActual, setAnimoActual] = useState("Tranquilo");
  const [textoDiario, setTextoDiario] = useState("");

  // Estado de edición de Perfil
  const [formPerfil, setFormPerfil] = useState({
    nombre: "",
    telefono: "",
    identificacion: "",
    contacto_emergencia: "",
  });
  const [guardandoPerfil, setGuardandoPerfil] = useState(false);

  const cargarDatosPaciente = useCallback(async () => {
    try {
      let activeSession = sessionParam;
      if (!activeSession?.user) {
        const { data } = await supabase.auth.getSession();
        activeSession = data.session;
      }

      if (!activeSession?.user?.email) {
        setCargando(false);
        setRefreshing(false);
        return;
      }

      const email = activeSession.user.email;
      const uid = activeSession.user.id;
      setUserId(uid);

      // Cargar diario local del usuario
      try {
        const rawDiario = await AsyncStorage.getItem(
          `@clinesfera_diario_${uid}`,
        );
        if (rawDiario) {
          setEntradasDiario(JSON.parse(rawDiario) as EntradaDiario[]);
        }
      } catch {
        // Ignorar si no hay diario previo
      }

      const [resRol, resCitas, resPsicos, resMedicos] = await Promise.all([
        supabase
          .from("roles_usuarios")
          .select(
            "id, correo, nombre, telefono, contacto_emergencia, identificacion",
          )
          .eq("correo", email)
          .maybeSingle(),
        supabase
          .from("citas")
          .select("*")
          .eq("paciente_correo", email)
          .order("fecha", { ascending: false })
          .order("hora_inicio", { ascending: false }),
        supabase
          .from("perfil_psicologo")
          .select(
            "psicologo_id, nombres, apellidos, nombre_comercial, especialidad, ciudad, precio_consulta, color_marca",
          )
          .eq("estado_verificacion", "aprobado"),
        supabase
          .from("perfil_medico")
          .select(
            "medico_id, nombres, apellidos, nombre_comercial, especialidad, ciudad, precio_consulta, color_marca",
          )
          .eq("estado_verificacion", "aprobado"),
      ]);

      // 1. Perfil del paciente
      if (resRol.data) {
        const row = resRol.data as PerfilPacienteRow;
        setPerfilRow(row);
        const nombreCompleto =
          row.nombre?.trim() ||
          (activeSession.user.user_metadata?.nombre as string) ||
          email.split("@")[0];
        setUserName(nombreCompleto.split(" ")[0]);
        setFormPerfil({
          nombre: row.nombre || nombreCompleto,
          telefono: row.telefono || "",
          identificacion: row.identificacion || "",
          contacto_emergencia: row.contacto_emergencia || "",
        });

        // Cargar pagos reales usando usuario_id (bigint)
        const { data: dataPagos } = await supabase
          .from("pagos")
          .select(
            "id, referencia_unica, metodo_pago, monto, estado, fecha_creacion",
          )
          .eq("usuario_id", row.id)
          .order("fecha_creacion", { ascending: false });

        if (dataPagos) {
          setPagos(dataPagos as PagoPaciente[]);
        }
      } else {
        const fallback =
          (activeSession.user.user_metadata?.nombre as string) ||
          email.split("@")[0];
        setUserName(fallback.split(" ")[0]);
      }

      // 2. Mapa de especialistas para enriquecer citas y el modal Agendar
      const mapaProfesionales = new Map<
        string,
        { nombre: string; especialidad: string }
      >();
      const listaDirectorio: EspecialistaPublico[] = [];

      if (!resPsicos.error && resPsicos.data) {
        resPsicos.data.forEach((p) => {
          const nombre =
            p.nombre_comercial?.trim() ||
            `Psic. ${p.nombres || ""} ${p.apellidos || ""}`.trim();
          const esp = p.especialidad || "Psicología";
          mapaProfesionales.set(p.psicologo_id, { nombre, especialidad: esp });
          listaDirectorio.push({
            id: p.psicologo_id,
            rol: "psicologo",
            nombre,
            especialidad: esp,
            ciudad: p.ciudad || "Online",
            precio: Number(p.precio_consulta) || 0,
            color: p.color_marca || "#4f46e5",
          });
        });
      }

      if (!resMedicos.error && resMedicos.data) {
        resMedicos.data.forEach((m) => {
          const base =
            m.nombre_comercial?.trim() ||
            `${m.nombres || ""} ${m.apellidos || ""}`.trim();
          const nombre =
            m.nombre_comercial?.trim() ||
            base.toLowerCase().startsWith("dr.") ||
            base.toLowerCase().startsWith("dra.")
              ? base
              : `Dr. ${base}`;
          const esp = m.especialidad || "Medicina General";
          mapaProfesionales.set(m.medico_id, { nombre, especialidad: esp });
          listaDirectorio.push({
            id: m.medico_id,
            rol: "medico",
            nombre,
            especialidad: esp,
            ciudad: m.ciudad || "Online",
            precio: Number(m.precio_consulta) || 0,
            color: m.color_marca || "#0d9488",
          });
        });
      }

      setEspecialistas(listaDirectorio);

      // 3. Citas reales y detección de próxima sesión
      if (!resCitas.error && resCitas.data) {
        const hoy = obtenerFechaLocalYYYYMMDD();
        const enriquecidas: CitaPaciente[] = (
          resCitas.data as CitaPaciente[]
        ).map((c) => {
          const profId = c.medico_id || c.psicologo_id || "";
          const info = mapaProfesionales.get(profId);
          return {
            ...c,
            profesional_nombre:
              info?.nombre ||
              (c.medico_id ? "Médico Especialista" : "Psicólogo Clínico"),
            profesional_especialidad:
              info?.especialidad ||
              (c.medico_id ? "Consulta Médica" : "Sesión Psicológica"),
          };
        });

        setCitas(enriquecidas);

        const futuras = enriquecidas
          .filter((c) => {
            const est = (c.estado || "").toLowerCase();
            return c.fecha >= hoy && est !== "cancelled" && est !== "cancelada";
          })
          .sort((a, b) =>
            `${a.fecha} ${a.hora_inicio || ""}`.localeCompare(
              `${b.fecha} ${b.hora_inicio || ""}`,
            ),
          );

        setProximaCita(futuras[0] || null);
      }
    } catch (e) {
      console.error("Error al cargar portal de paciente:", e);
    } finally {
      setCargando(false);
      setRefreshing(false);
    }
  }, [sessionParam]);

  useEffect(() => {
    if (isFocused) {
      cargarDatosPaciente();
    }
  }, [isFocused, cargarDatosPaciente]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarDatosPaciente();
  };

  const handleLogout = () => {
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

  const ingresarSalaVirtual = (cita: CitaPaciente | null) => {
    const enlace = cita?.meet_url || cita?.enlace_reunion;
    if (!enlace) {
      Alert.alert(
        "Enlace pendiente",
        "Tu especialista aún no ha cargado el enlace de videollamada para esta sesión.",
      );
      return;
    }
    Linking.openURL(enlace).catch(() =>
      Alert.alert("Error", "No se pudo abrir el enlace de la videollamada."),
    );
  };

  const guardarEntradaDiario = async () => {
    if (!textoDiario.trim()) {
      Alert.alert(
        "Nota vacía",
        "Escribe cómo te sientes hoy antes de guardar.",
      );
      return;
    }
    if (!userId) return;

    const nueva: EntradaDiario = {
      id: String(Date.now()),
      fecha: new Date().toLocaleDateString("es-ES", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      animo: animoActual,
      texto: textoDiario.trim(),
    };

    const actualizadas = [nueva, ...entradasDiario];
    setEntradasDiario(actualizadas);
    setTextoDiario("");

    try {
      await AsyncStorage.setItem(
        `@clinesfera_diario_${userId}`,
        JSON.stringify(actualizadas),
      );
    } catch (e) {
      console.error("Error guardando diario local:", e);
    }
  };

  const eliminarEntradaDiario = async (entryId: string) => {
    if (!userId) return;
    const filtradas = entradasDiario.filter((e) => e.id !== entryId);
    setEntradasDiario(filtradas);
    try {
      await AsyncStorage.setItem(
        `@clinesfera_diario_${userId}`,
        JSON.stringify(filtradas),
      );
    } catch {
      // Silencioso
    }
  };

  const guardarPerfilPaciente = async () => {
    if (!perfilRow?.id) {
      Alert.alert("Aviso", "No se encontró tu registro para actualizar.");
      return;
    }

    setGuardandoPerfil(true);
    try {
      const { error } = await supabase
        .from("roles_usuarios")
        .update({
          nombre: formPerfil.nombre.trim() || null,
          telefono: formPerfil.telefono.trim() || null,
          identificacion: formPerfil.identificacion.trim() || null,
          contacto_emergencia: formPerfil.contacto_emergencia.trim() || null,
        })
        .eq("id", perfilRow.id);

      if (error) throw error;

      if (formPerfil.nombre.trim()) {
        setUserName(formPerfil.nombre.trim().split(" ")[0]);
      }
      setModalActivo(null);
      Alert.alert(
        "Perfil actualizado",
        "Tus datos personales fueron guardados.",
      );
      cargarDatosPaciente();
    } catch (err: unknown) {
      Alert.alert(
        "Error",
        err instanceof Error
          ? err.message
          : "No se pudieron guardar tus datos.",
      );
    } finally {
      setGuardandoPerfil(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.container}>
        {/* HEADER PERFIL PACIENTE */}
        <View style={styles.header}>
          <View style={styles.greetingContainer}>
            {cargando ? (
              <ActivityIndicator
                size="small"
                color={ACCENT_COLOR}
                style={{ alignSelf: "flex-start", marginBottom: 4 }}
              />
            ) : (
              <Text style={styles.greetingText} numberOfLines={1}>
                Hola, {userName}
              </Text>
            )}
            <Text style={styles.subtitleText}>Tu bienestar es prioridad</Text>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.logoutButton}
              onPress={handleLogout}
              activeOpacity={0.75}
            >
              <Ionicons name="power-outline" size={20} color="#ef4444" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.profileAvatar}
              onPress={() => setModalActivo("perfil")}
              activeOpacity={0.8}
            >
              <Text style={styles.avatarText}>
                {userName.charAt(0).toUpperCase()}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          style={styles.contentContainer}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={ACCENT_COLOR}
            />
          }
        >
          {/* TARJETA PRÓXIMA SESIÓN */}
          <Text style={styles.sectionTitle}>Próxima Sesión</Text>

          {cargando ? (
            <View style={styles.emptyAppointmentCard}>
              <ActivityIndicator size="large" color={ACCENT_COLOR} />
            </View>
          ) : proximaCita ? (
            <View style={styles.nextAppointmentCard}>
              <View style={styles.appointmentHeader}>
                <View style={styles.psychologistInfo}>
                  <View style={styles.psyAvatar}>
                    <Ionicons
                      name={proximaCita.medico_id ? "medkit" : "person"}
                      size={20}
                      color={ACCENT_COLOR}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.psyName} numberOfLines={1}>
                      {proximaCita.profesional_nombre}
                    </Text>
                    <Text style={styles.psySpecialty} numberOfLines={1}>
                      {proximaCita.profesional_especialidad}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.appointmentDetails}>
                <View style={styles.detailRow}>
                  <Ionicons
                    name="calendar-outline"
                    size={17}
                    color={ACCENT_COLOR}
                  />
                  <Text style={styles.detailText}>
                    {formatearFechaBonita(proximaCita.fecha)}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Ionicons
                    name="time-outline"
                    size={17}
                    color={ACCENT_COLOR}
                  />
                  <Text style={styles.detailText}>
                    {(proximaCita.hora_inicio || "00:00").slice(0, 5)}
                    {proximaCita.hora_fin
                      ? ` - ${proximaCita.hora_fin.slice(0, 5)}`
                      : ""}{" "}
                    ({proximaCita.modalidad || "Virtual"})
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.enterRoomButton}
                activeOpacity={0.85}
                onPress={() => ingresarSalaVirtual(proximaCita)}
              >
                <Ionicons name="videocam" size={20} color="#ffffff" />
                <Text style={styles.enterRoomText}>
                  {proximaCita.meet_url || proximaCita.enlace_reunion
                    ? "Ingresar a la Sala Virtual"
                    : "Ver Estado de Sala Virtual"}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.emptyAppointmentCard}>
              <Ionicons name="calendar-outline" size={44} color="#cbd5e1" />
              <Text style={styles.emptyApptTitle}>
                No tienes sesiones próximas
              </Text>
              <Text style={styles.emptyApptSub}>
                Explora especialistas verificados y reserva tu siguiente cita en
                segundos.
              </Text>
              <TouchableOpacity
                style={styles.bookNowBtn}
                onPress={() => setModalActivo("agendar")}
                activeOpacity={0.85}
              >
                <Text style={styles.bookNowText}>Buscar Especialista</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* CUADRÍCULA DE HERRAMIENTAS */}
          <Text style={styles.sectionTitle}>Mis Herramientas</Text>
          <View style={styles.quickActionsGrid}>
            <TouchableOpacity
              style={styles.actionCard}
              activeOpacity={0.75}
              onPress={() => setModalActivo("agendar")}
            >
              <View style={[styles.iconWrapper, { backgroundColor: SOFT_BG }]}>
                <Ionicons name="calendar" size={25} color={ACCENT_COLOR} />
              </View>
              <Text style={styles.actionText}>Agendar</Text>
              <Text style={styles.actionSub}>
                {especialistas.length} especialistas
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionCard}
              activeOpacity={0.75}
              onPress={() => setModalActivo("diario")}
            >
              <View
                style={[styles.iconWrapper, { backgroundColor: "#d1fae5" }]}
              >
                <Ionicons name="journal" size={25} color="#059669" />
              </View>
              <Text style={styles.actionText}>Mi Diario</Text>
              <Text style={styles.actionSub}>
                {entradasDiario.length} notas
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionCard}
              activeOpacity={0.75}
              onPress={() => setModalActivo("historial")}
            >
              <View
                style={[styles.iconWrapper, { backgroundColor: "#e0f2fe" }]}
              >
                <Ionicons name="folder-open" size={25} color="#0284c7" />
              </View>
              <Text style={styles.actionText}>Historial</Text>
              <Text style={styles.actionSub}>{citas.length} citas</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionCard}
              activeOpacity={0.75}
              onPress={() => setModalActivo("pagos")}
            >
              <View
                style={[styles.iconWrapper, { backgroundColor: "#fef3c7" }]}
              >
                <Ionicons name="card" size={25} color="#d97706" />
              </View>
              <Text style={styles.actionText}>Pagos</Text>
              <Text style={styles.actionSub}>{pagos.length} registros</Text>
            </TouchableOpacity>
          </View>

          {/* TARJETA PSIEDUCA */}
          <TouchableOpacity
            style={styles.psieducaCard}
            activeOpacity={0.85}
            onPress={() =>
              setTipIndex((prev) => (prev + 1) % TIPS_BIENESTAR.length)
            }
          >
            <View style={styles.psieducaHeader}>
              <View style={styles.psieducaTitleRow}>
                <Ionicons name="bulb-outline" size={20} color="#d97706" />
                <Text style={styles.psieducaTitle}>Tip de Bienestar</Text>
              </View>
              <Text style={styles.psieducaNext}>Siguiente →</Text>
            </View>
            <Text style={styles.psieducaText}>{TIPS_BIENESTAR[tipIndex]}</Text>
          </TouchableOpacity>

          <View style={styles.bottomSpacer} />
        </ScrollView>

        {/* MODAL: AGENDAR / DIRECTORIO NATIVO */}
        <Modal
          visible={modalActivo === "agendar"}
          animationType="slide"
          transparent
          onRequestClose={() => setModalActivo(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Agendar Consulta</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalActivo(null)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.directoryBannerBtn}
                onPress={() => {
                  setModalActivo(null);
                  navigation.navigate("Directorio");
                }}
              >
                <Ionicons name="sparkles" size={18} color="#ffffff" />
                <Text style={styles.directoryBannerText}>
                  Abrir Directorio Completo + SmartMatch
                </Text>
              </TouchableOpacity>

              <ScrollView showsVerticalScrollIndicator={false}>
                {especialistas.length === 0 ? (
                  <Text style={styles.emptyModalText}>
                    Aún no hay especialistas disponibles para agendar.
                  </Text>
                ) : (
                  especialistas.map((esp) => (
                    <TouchableOpacity
                      key={esp.id}
                      style={styles.specialistCard}
                      onPress={() => {
                        setModalActivo(null);
                        navigation.navigate("PerfilPublico", {
                          profesionalId: esp.id,
                        });
                      }}
                    >
                      <View
                        style={[
                          styles.specAvatar,
                          { backgroundColor: esp.color },
                        ]}
                      >
                        <Text style={styles.specAvatarText}>
                          {esp.nombre.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.specName} numberOfLines={1}>
                          {esp.nombre}
                        </Text>
                        <Text style={styles.specSub} numberOfLines={1}>
                          {esp.especialidad} • {esp.ciudad}
                        </Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={styles.specPrice}>
                          {esp.precio > 0 ? `$${esp.precio}` : "Consultar"}
                        </Text>
                        <Text style={[styles.specAction, { color: esp.color }]}>
                          Reservar →
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* MODAL: MI DIARIO TERAPÉUTICO */}
        <Modal
          visible={modalActivo === "diario"}
          animationType="slide"
          transparent
          onRequestClose={() => setModalActivo(null)}
        >
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.modalSheet}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Mi Diario Privado</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalActivo(null)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={styles.fieldLabel}>¿Cómo te sientes hoy?</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, marginBottom: 14 }}
                >
                  {ESTADOS_ANIMO.map((item) => {
                    const activo = animoActual === item.key;
                    return (
                      <TouchableOpacity
                        key={item.key}
                        style={[
                          styles.moodChip,
                          activo && {
                            backgroundColor: SOFT_BG,
                            borderColor: ACCENT_COLOR,
                          },
                        ]}
                        onPress={() => setAnimoActual(item.key)}
                      >
                        <Text style={styles.moodText}>
                          {item.emoji} {item.key}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <TextInput
                  style={styles.diaryInput}
                  placeholder="Escribe tus pensamientos, emociones o logros del día..."
                  placeholderTextColor="#94a3b8"
                  multiline
                  value={textoDiario}
                  onChangeText={setTextoDiario}
                  textAlignVertical="top"
                />

                <TouchableOpacity
                  style={styles.primaryModalBtn}
                  onPress={guardarEntradaDiario}
                >
                  <Text style={styles.primaryModalBtnText}>
                    Guardar en Mi Diario
                  </Text>
                </TouchableOpacity>

                {entradasDiario.length === 0 ? (
                  <Text style={styles.emptyModalText}>
                    Tus notas se guardan de forma privada en este dispositivo.
                  </Text>
                ) : (
                  entradasDiario.map((entry) => (
                    <View key={entry.id} style={styles.diaryEntryCard}>
                      <View style={styles.diaryEntryTop}>
                        <Text style={styles.diaryEntryMood}>
                          {entry.animo} • {entry.fecha}
                        </Text>
                        <TouchableOpacity
                          onPress={() => eliminarEntradaDiario(entry.id)}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={16}
                            color="#ef4444"
                          />
                        </TouchableOpacity>
                      </View>
                      <Text style={styles.diaryEntryText}>{entry.texto}</Text>
                    </View>
                  ))
                )}
              </ScrollView>
            </KeyboardAvoidingView>
          </View>
        </Modal>

        {/* MODAL: HISTORIAL DE CITAS */}
        <Modal
          visible={modalActivo === "historial"}
          animationType="slide"
          transparent
          onRequestClose={() => setModalActivo(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Historial de Citas</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalActivo(null)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                {citas.length === 0 ? (
                  <Text style={styles.emptyModalText}>
                    Aún no tienes citas registradas en tu historial.
                  </Text>
                ) : (
                  citas.map((c) => {
                    const badge = obtenerBadgeEstado(c.estado);
                    return (
                      <View key={c.id} style={styles.historyCard}>
                        <View style={styles.historyTop}>
                          <Text style={styles.historyTitle} numberOfLines={1}>
                            {c.profesional_nombre}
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
                        <Text style={styles.historyMeta}>
                          {c.fecha} • {(c.hora_inicio || "00:00").slice(0, 5)} •{" "}
                          {c.modalidad || "Virtual"}
                        </Text>
                        {(c.meet_url || c.enlace_reunion) && (
                          <TouchableOpacity
                            style={styles.inlineLinkBtn}
                            onPress={() => ingresarSalaVirtual(c)}
                          >
                            <Ionicons
                              name="videocam-outline"
                              size={15}
                              color={ACCENT_COLOR}
                            />
                            <Text style={styles.inlineLinkText}>
                              Abrir enlace de sesión
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* MODAL: PAGOS */}
        <Modal
          visible={modalActivo === "pagos"}
          animationType="slide"
          transparent
          onRequestClose={() => setModalActivo(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Mis Pagos</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalActivo(null)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                {pagos.length === 0 ? (
                  <Text style={styles.emptyModalText}>
                    No tienes pagos registrados todavía.
                  </Text>
                ) : (
                  pagos.map((p) => {
                    const badge = obtenerBadgeEstado(p.estado);
                    return (
                      <View key={p.id} style={styles.historyCard}>
                        <View style={styles.historyTop}>
                          <Text style={styles.historyTitle} numberOfLines={1}>
                            {p.referencia_unica || "Pago de consulta"}
                          </Text>
                          <Text style={styles.pagoAmount}>
                            ${Number(p.monto || 0).toFixed(2)}
                          </Text>
                        </View>
                        <View style={styles.historyTop}>
                          <Text style={styles.historyMeta}>
                            {formatearFechaBonita(p.fecha_creacion)}
                            {p.metodo_pago ? ` • ${p.metodo_pago}` : ""}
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
                    );
                  })
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* MODAL: MI PERFIL DE PACIENTE */}
        <Modal
          visible={modalActivo === "perfil"}
          animationType="slide"
          transparent
          onRequestClose={() => setModalActivo(null)}
        >
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.modalSheet}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Mi Perfil</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalActivo(null)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={styles.fieldLabel}>Nombre Completo</Text>
                <TextInput
                  style={styles.profileInput}
                  value={formPerfil.nombre}
                  onChangeText={(t) =>
                    setFormPerfil((p) => ({ ...p, nombre: t }))
                  }
                  placeholder="Tu nombre"
                  placeholderTextColor="#94a3b8"
                />

                <Text style={styles.fieldLabel}>Cédula / Identificación</Text>
                <TextInput
                  style={styles.profileInput}
                  value={formPerfil.identificacion}
                  onChangeText={(t) =>
                    setFormPerfil((p) => ({ ...p, identificacion: t }))
                  }
                  placeholder="Ej. 1002345678"
                  placeholderTextColor="#94a3b8"
                />

                <Text style={styles.fieldLabel}>Teléfono</Text>
                <TextInput
                  style={styles.profileInput}
                  value={formPerfil.telefono}
                  onChangeText={(t) =>
                    setFormPerfil((p) => ({ ...p, telefono: t }))
                  }
                  keyboardType="phone-pad"
                  placeholder="0991234567"
                  placeholderTextColor="#94a3b8"
                />

                <Text style={styles.fieldLabel}>Contacto de Emergencia</Text>
                <TextInput
                  style={styles.profileInput}
                  value={formPerfil.contacto_emergencia}
                  onChangeText={(t) =>
                    setFormPerfil((p) => ({ ...p, contacto_emergencia: t }))
                  }
                  placeholder="Nombre y teléfono de familiar"
                  placeholderTextColor="#94a3b8"
                />

                <TouchableOpacity
                  style={[
                    styles.primaryModalBtn,
                    guardandoPerfil && { opacity: 0.65 },
                  ]}
                  onPress={guardarPerfilPaciente}
                  disabled={guardandoPerfil}
                >
                  {guardandoPerfil ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.primaryModalBtnText}>
                      Guardar Cambios
                    </Text>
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
  greetingContainer: { flex: 1, marginRight: 12 },
  greetingText: {
    fontSize: 25,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 2,
    textTransform: "capitalize",
  },
  subtitleText: { fontSize: 13, color: "#64748b", fontWeight: "600" },
  headerActions: { flexDirection: "row", gap: 10, alignItems: "center" },
  logoutButton: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#fef2f2",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#fee2e2",
  },
  profileAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: SOFT_BG,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: ACCENT_COLOR,
  },
  avatarText: { fontSize: 18, fontWeight: "900", color: ACCENT_COLOR },
  contentContainer: { flex: 1, paddingHorizontal: 20 },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0f172a",
    marginTop: 20,
    marginBottom: 12,
  },
  nextAppointmentCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: "#ddd6fe",
    shadowColor: ACCENT_COLOR,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  appointmentHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  psychologistInfo: { flexDirection: "row", alignItems: "center", flex: 1 },
  psyAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: SOFT_BG,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  psyName: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  psySpecialty: {
    fontSize: 13,
    color: ACCENT_COLOR,
    fontWeight: "600",
    marginTop: 2,
  },
  appointmentDetails: {
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  detailText: { fontSize: 14, color: "#334155", fontWeight: "600" },
  enterRoomButton: {
    flexDirection: "row",
    backgroundColor: ACCENT_COLOR,
    paddingVertical: 15,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  enterRoomText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  emptyAppointmentCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 26,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  emptyApptTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0f172a",
    marginTop: 10,
  },
  emptyApptSub: {
    fontSize: 13,
    color: "#64748b",
    textAlign: "center",
    marginTop: 4,
    lineHeight: 19,
  },
  bookNowBtn: {
    marginTop: 16,
    backgroundColor: ACCENT_COLOR,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  bookNowText: { color: "#ffffff", fontSize: 14, fontWeight: "800" },
  quickActionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 12,
  },
  actionCard: {
    width: "48%",
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 18,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  iconWrapper: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 10,
  },
  actionText: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  actionSub: {
    fontSize: 12,
    color: "#64748b",
    fontWeight: "600",
    marginTop: 2,
  },
  psieducaCard: {
    backgroundColor: "#fffbeb",
    borderRadius: 20,
    padding: 18,
    marginTop: 22,
    borderWidth: 1,
    borderColor: "#fde68a",
  },
  psieducaHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  psieducaTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  psieducaTitle: { fontSize: 15, fontWeight: "800", color: "#92400e" },
  psieducaNext: { fontSize: 12, fontWeight: "700", color: "#b45309" },
  psieducaText: { fontSize: 14, lineHeight: 21, color: "#78350f" },
  bottomSpacer: { height: 40 },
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
    maxHeight: "85%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalTitle: { fontSize: 20, fontWeight: "900", color: "#0f172a" },
  modalCloseBtn: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
  },
  directoryBannerBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: ACCENT_COLOR,
    paddingVertical: 14,
    borderRadius: 14,
    marginBottom: 16,
  },
  directoryBannerText: { color: "#ffffff", fontSize: 14, fontWeight: "800" },
  specialistCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 16,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 10,
  },
  specAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  specAvatarText: { color: "#ffffff", fontSize: 18, fontWeight: "900" },
  specName: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  specSub: { fontSize: 12, color: "#64748b", marginTop: 2 },
  specPrice: { fontSize: 14, fontWeight: "900", color: "#0f172a" },
  specAction: { fontSize: 12, fontWeight: "800", marginTop: 2 },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
    textTransform: "uppercase",
    marginBottom: 8,
  },
  moodChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  moodText: { fontSize: 13, fontWeight: "700", color: "#0f172a" },
  diaryInput: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 14,
    padding: 14,
    minHeight: 96,
    fontSize: 15,
    color: "#0f172a",
    marginBottom: 12,
  },
  profileInput: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: "#0f172a",
    marginBottom: 14,
  },
  primaryModalBtn: {
    backgroundColor: ACCENT_COLOR,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
    marginBottom: 18,
  },
  primaryModalBtnText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  diaryEntryCard: {
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 10,
  },
  diaryEntryTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  diaryEntryMood: { fontSize: 12, fontWeight: "800", color: ACCENT_COLOR },
  diaryEntryText: { fontSize: 14, color: "#334155", lineHeight: 20 },
  emptyModalText: {
    textAlign: "center",
    color: "#94a3b8",
    fontSize: 14,
    fontWeight: "600",
    paddingVertical: 28,
  },
  historyCard: {
    backgroundColor: "#f8fafc",
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 10,
  },
  historyTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  historyTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#0f172a",
    flex: 1,
    marginRight: 8,
  },
  historyMeta: { fontSize: 12, color: "#64748b", fontWeight: "600" },
  pagoAmount: { fontSize: 15, fontWeight: "900", color: "#0f172a" },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusPillText: {
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  inlineLinkBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 8,
  },
  inlineLinkText: { fontSize: 13, fontWeight: "800", color: ACCENT_COLOR },
});
