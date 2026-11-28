import React, { useState, useEffect, useCallback } from "react";
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Modal,
  FlatList,
  StatusBar,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";

interface PacienteResumen {
  id: string;
  nombres?: string | null;
  apellidos?: string | null;
  nombre_completo?: string | null;
  email?: string | null;
  telefono?: string | null;
}

interface NewAppointmentScreenProps {
  route: {
    params?: {
      session?: Session | null;
      userRole?: RolUsuario | null;
      pacientePreseleccionado?: PacienteResumen | null;
    };
  };
  navigation: {
    goBack: () => void;
  };
}

function getRoleAccent(role: RolUsuario): string {
  if (role === "medico") return "#0d9488";
  if (role === "secretaria") return "#0284c7";
  return "#4f46e5";
}

function formatDateLocal(date: Date): string {
  const anio = date.getFullYear();
  const mes = String(date.getMonth() + 1).padStart(2, "0");
  const dia = String(date.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function formatTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function minutosDesdeMedianoche(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

function construirHoraInicial(horas: number, minutos = 0): Date {
  const d = new Date();
  d.setHours(horas, minutos, 0, 0);
  return d;
}

export default function NewAppointmentScreen({
  route,
  navigation,
}: NewAppointmentScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const preseleccionado = route.params?.pacientePreseleccionado ?? null;
  const accentColor = getRoleAccent(userRole);

  const [loading, setLoading] = useState(false);
  const [profesionalObjetivo, setProfesionalObjetivo] = useState<{
    columna: "medico_id" | "psicologo_id";
    id: string;
  } | null>(null);

  // Datos de la cita
  const [pacienteNombre, setPacienteNombre] = useState(
    preseleccionado
      ? `${preseleccionado.nombres || ""} ${preseleccionado.apellidos || ""}`.trim() ||
          preseleccionado.nombre_completo ||
          ""
      : "",
  );
  const [pacienteCorreo, setPacienteCorreo] = useState(
    preseleccionado?.email || "",
  );
  const [pacienteTelefono, setPacienteTelefono] = useState(
    preseleccionado?.telefono || "",
  );
  const [enlaceReunion, setEnlaceReunion] = useState("");

  // Fecha y horas
  const [fecha, setFecha] = useState<Date>(new Date());
  const [horaInicio, setHoraInicio] = useState<Date>(
    construirHoraInicial(10, 0),
  );
  const [horaFin, setHoraFin] = useState<Date>(construirHoraInicial(11, 0));

  // Modalidad
  const [modalidad, setModalidad] = useState<"Virtual" | "Presencial">(
    "Virtual",
  );

  // Pickers nativos
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePickerInicio, setShowTimePickerInicio] = useState(false);
  const [showTimePickerFin, setShowTimePickerFin] = useState(false);

  // Modal selector de pacientes existentes
  const [modalPacientes, setModalPacientes] = useState(false);
  const [pacientes, setPacientes] = useState<PacienteResumen[]>([]);
  const [busquedaPaciente, setBusquedaPaciente] = useState("");
  const [cargandoPacientes, setCargandoPacientes] = useState(false);

  const resolverContextoProfesional = useCallback(async () => {
    let currentSession = sessionParam;
    if (!currentSession?.user?.id) {
      const { data } = await supabase.auth.getSession();
      currentSession = data.session;
    }
    if (!currentSession?.user?.id) return null;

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

    const objetivo = { columna, id: ownerId };
    setProfesionalObjetivo(objetivo);
    return objetivo;
  }, [sessionParam, userRole]);

  useEffect(() => {
    resolverContextoProfesional();
  }, [resolverContextoProfesional]);

  const abrirSelectorPacientes = async () => {
    setModalPacientes(true);
    setCargandoPacientes(true);
    try {
      const objetivo =
        profesionalObjetivo || (await resolverContextoProfesional());
      if (!objetivo) return;

      const { data, error } = await supabase
        .from("pacientes")
        .select("id, nombres, apellidos, nombre_completo, email, telefono")
        .eq(objetivo.columna, objetivo.id)
        .order("apellidos", { ascending: true });

      if (!error && data) {
        setPacientes(data as PacienteResumen[]);
      }
    } catch (error) {
      console.error("Error cargando lista de pacientes:", error);
    } finally {
      setCargandoPacientes(false);
    }
  };

  const seleccionarPaciente = (item: PacienteResumen) => {
    const nombre =
      `${item.nombres || ""} ${item.apellidos || ""}`.trim() ||
      item.nombre_completo ||
      "";
    setPacienteNombre(nombre);
    setPacienteCorreo(item.email || "");
    setPacienteTelefono(item.telefono || "");
    setModalPacientes(false);
    setBusquedaPaciente("");
  };

  const agendarCita = async () => {
    const nombreLimpio = pacienteNombre.trim();
    const correoLimpio = pacienteCorreo.trim().toLowerCase();

    if (!nombreLimpio) {
      Alert.alert("Incompleto", "Por favor ingresa el nombre del paciente.");
      return;
    }

    if (minutosDesdeMedianoche(horaFin) <= minutosDesdeMedianoche(horaInicio)) {
      Alert.alert(
        "Horario inválido",
        "La hora de fin debe ser posterior a la hora de inicio.",
      );
      return;
    }

    setLoading(true);

    try {
      const objetivo =
        profesionalObjetivo || (await resolverContextoProfesional());

      if (!objetivo) {
        throw new Error(
          "No se pudo validar tu sesión. Cierra sesión e ingresa nuevamente.",
        );
      }

      const { data: tu } = await supabase
        .from("tenant_users")
        .select("tenant_id")
        .eq("usuario_id", objetivo.id)
        .maybeSingle();

      const enlaceLimpio =
        modalidad === "Virtual" ? enlaceReunion.trim() || null : null;

      const { error } = await supabase.from("citas").insert([
        {
          tenant_id: tu?.tenant_id ?? null,
          [objetivo.columna]: objetivo.id,
          nombre_paciente: nombreLimpio,
          paciente_correo: correoLimpio || null,
          paciente_telefono: pacienteTelefono.trim() || null,
          fecha: formatDateLocal(fecha),
          hora_inicio: `${formatTime(horaInicio)}:00`,
          hora_fin: `${formatTime(horaFin)}:00`,
          modalidad,
          enlace_reunion: enlaceLimpio,
          meet_url: enlaceLimpio,
          estado: "confirmed",
        },
      ]);

      if (error) {
        throw new Error(error.message);
      }

      Alert.alert("¡Éxito!", "Cita agendada correctamente en Clinesfera.");
      navigation.goBack();
    } catch (error: unknown) {
      console.error("Error agendando cita en Supabase:", error);
      const mensaje =
        error instanceof Error
          ? error.message
          : "Ocurrió un problema de conexión.";
      Alert.alert("Error al Agendar", mensaje);
    } finally {
      setLoading(false);
    }
  };

  const pacientesFiltrados = pacientes.filter((p) => {
    const q = busquedaPaciente.trim().toLowerCase();
    if (!q) return true;
    const texto =
      `${p.nombres || ""} ${p.apellidos || ""} ${p.nombre_completo || ""} ${p.email || ""}`.toLowerCase();
    return texto.includes(q);
  });

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={styles.container}
    >
      <StatusBar barStyle="dark-content" />

      <ScrollView
        contentContainerStyle={styles.formContainer}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* BOTÓN RÁPIDO PARA ELEGIR PACIENTE EXISTENTE */}
        <TouchableOpacity
          style={[styles.selectPatientBtn, { borderColor: accentColor }]}
          onPress={abrirSelectorPacientes}
          activeOpacity={0.75}
        >
          <Ionicons name="people-outline" size={20} color={accentColor} />
          <Text style={[styles.selectPatientText, { color: accentColor }]}>
            Seleccionar paciente existente
          </Text>
          <Ionicons name="chevron-forward" size={18} color={accentColor} />
        </TouchableOpacity>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Nombre del Paciente *</Text>
          <TextInput
            style={styles.input}
            value={pacienteNombre}
            onChangeText={setPacienteNombre}
            placeholder="Ej. Juan Pérez"
            placeholderTextColor="#94a3b8"
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Correo del Paciente</Text>
          <TextInput
            style={styles.input}
            value={pacienteCorreo}
            onChangeText={setPacienteCorreo}
            placeholder="juan@correo.com"
            placeholderTextColor="#94a3b8"
            keyboardType="email-address"
            autoCapitalize="none"
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Teléfono / WhatsApp</Text>
          <TextInput
            style={styles.input}
            value={pacienteTelefono}
            onChangeText={setPacienteTelefono}
            placeholder="0991234567"
            placeholderTextColor="#94a3b8"
            keyboardType="phone-pad"
          />
        </View>

        {/* SELECTOR DE MODALIDAD */}
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Modalidad de la Sesión</Text>
          <View style={styles.modalidadContainer}>
            <TouchableOpacity
              style={[
                styles.modalityBtn,
                modalidad === "Virtual" && {
                  backgroundColor: accentColor,
                  shadowColor: accentColor,
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.25,
                  shadowRadius: 4,
                  elevation: 3,
                },
              ]}
              onPress={() => setModalidad("Virtual")}
            >
              <Ionicons
                name="videocam"
                size={20}
                color={modalidad === "Virtual" ? "#fff" : "#64748b"}
              />
              <Text
                style={[
                  styles.modalityText,
                  modalidad === "Virtual" && styles.modalityTextActive,
                ]}
              >
                Virtual
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.modalityBtn,
                modalidad === "Presencial" && {
                  backgroundColor: accentColor,
                  shadowColor: accentColor,
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.25,
                  shadowRadius: 4,
                  elevation: 3,
                },
              ]}
              onPress={() => setModalidad("Presencial")}
            >
              <Ionicons
                name="business"
                size={20}
                color={modalidad === "Presencial" ? "#fff" : "#64748b"}
              />
              <Text
                style={[
                  styles.modalityText,
                  modalidad === "Presencial" && styles.modalityTextActive,
                ]}
              >
                Presencial
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {modalidad === "Virtual" && (
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Enlace de Teleconsulta (Opcional)</Text>
            <TextInput
              style={styles.input}
              value={enlaceReunion}
              onChangeText={setEnlaceReunion}
              placeholder="https://meet.google.com/..."
              placeholderTextColor="#94a3b8"
              autoCapitalize="none"
              keyboardType="url"
            />
          </View>
        )}

        {/* FECHA */}
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Fecha</Text>
          <TouchableOpacity
            style={styles.datePickerBtn}
            onPress={() => setShowDatePicker(true)}
          >
            <Ionicons name="calendar-outline" size={20} color={accentColor} />
            <Text style={styles.datePickerText}>{formatDateLocal(fecha)}</Text>
          </TouchableOpacity>
          {showDatePicker && (
            <DateTimePicker
              value={fecha}
              mode="date"
              display="default"
              onChange={(_event, selectedDate) => {
                setShowDatePicker(Platform.OS === "ios");
                if (selectedDate) setFecha(selectedDate);
              }}
            />
          )}
        </View>

        {/* HORAS */}
        <View style={styles.row}>
          <View style={[styles.inputGroup, { flex: 1, marginRight: 10 }]}>
            <Text style={styles.label}>Hora Inicio</Text>
            <TouchableOpacity
              style={styles.datePickerBtn}
              onPress={() => setShowTimePickerInicio(true)}
            >
              <Ionicons name="time-outline" size={20} color={accentColor} />
              <Text style={styles.datePickerText}>
                {formatTime(horaInicio)}
              </Text>
            </TouchableOpacity>
            {showTimePickerInicio && (
              <DateTimePicker
                value={horaInicio}
                mode="time"
                is24Hour={true}
                display="default"
                onChange={(_event, selectedTime) => {
                  setShowTimePickerInicio(Platform.OS === "ios");
                  if (selectedTime) {
                    setHoraInicio(selectedTime);
                    const nuevaFin = new Date(selectedTime);
                    nuevaFin.setHours(selectedTime.getHours() + 1);
                    if (
                      minutosDesdeMedianoche(nuevaFin) >
                      minutosDesdeMedianoche(selectedTime)
                    ) {
                      setHoraFin(nuevaFin);
                    }
                  }
                }}
              />
            )}
          </View>

          <View style={[styles.inputGroup, { flex: 1 }]}>
            <Text style={styles.label}>Hora Fin</Text>
            <TouchableOpacity
              style={styles.datePickerBtn}
              onPress={() => setShowTimePickerFin(true)}
            >
              <Ionicons name="time-outline" size={20} color={accentColor} />
              <Text style={styles.datePickerText}>{formatTime(horaFin)}</Text>
            </TouchableOpacity>
            {showTimePickerFin && (
              <DateTimePicker
                value={horaFin}
                mode="time"
                is24Hour={true}
                display="default"
                onChange={(_event, selectedTime) => {
                  setShowTimePickerFin(Platform.OS === "ios");
                  if (selectedTime) setHoraFin(selectedTime);
                }}
              />
            )}
          </View>
        </View>

        <TouchableOpacity
          style={[
            styles.button,
            { backgroundColor: accentColor, shadowColor: accentColor },
            loading && { opacity: 0.65 },
          ]}
          onPress={agendarCita}
          disabled={loading}
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.buttonText}>Confirmar y Agendar</Text>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* MODAL SELECTOR DE PACIENTES */}
      <Modal
        visible={modalPacientes}
        animationType="slide"
        transparent
        onRequestClose={() => setModalPacientes(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Elegir Paciente</Text>
              <TouchableOpacity
                onPress={() => setModalPacientes(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={22} color="#64748b" />
              </TouchableOpacity>
            </View>

            <View style={styles.searchBox}>
              <Ionicons name="search" size={18} color="#94a3b8" />
              <TextInput
                style={styles.searchInput}
                placeholder="Buscar por nombre o correo..."
                placeholderTextColor="#94a3b8"
                value={busquedaPaciente}
                onChangeText={setBusquedaPaciente}
              />
            </View>

            {cargandoPacientes ? (
              <ActivityIndicator
                size="large"
                color={accentColor}
                style={{ marginVertical: 40 }}
              />
            ) : pacientesFiltrados.length === 0 ? (
              <Text style={styles.emptyModalText}>
                No hay pacientes registrados que coincidan.
              </Text>
            ) : (
              <FlatList
                data={pacientesFiltrados}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => {
                  const nombre =
                    `${item.nombres || ""} ${item.apellidos || ""}`.trim() ||
                    item.nombre_completo ||
                    "Paciente";
                  return (
                    <TouchableOpacity
                      style={styles.patientItem}
                      onPress={() => seleccionarPaciente(item)}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.patientItemName}>{nombre}</Text>
                        <Text style={styles.patientItemSub}>
                          {item.email || item.telefono || "Sin contacto"}
                        </Text>
                      </View>
                      <Ionicons
                        name="add-circle-outline"
                        size={22}
                        color={accentColor}
                      />
                    </TouchableOpacity>
                  );
                }}
              />
            )}
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#ffffff" },
  formContainer: { padding: 24, paddingBottom: 50 },
  selectPatientBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f8fafc",
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
    marginBottom: 22,
  },
  selectPatientText: {
    flex: 1,
    marginLeft: 10,
    fontSize: 14,
    fontWeight: "800",
  },
  inputGroup: { marginBottom: 20 },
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
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: "#0f172a",
    fontWeight: "500",
  },
  modalidadContainer: {
    flexDirection: "row",
    backgroundColor: "#f1f5f9",
    borderRadius: 14,
    padding: 4,
  },
  modalityBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 10,
    gap: 8,
  },
  modalityText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#64748b",
  },
  modalityTextActive: {
    color: "#ffffff",
  },
  datePickerBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  datePickerText: {
    fontSize: 16,
    color: "#0f172a",
    fontWeight: "600",
  },
  row: { flexDirection: "row", justifyContent: "space-between" },
  button: {
    backgroundColor: "#4f46e5",
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 12,
    shadowColor: "#4f46e5",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  buttonText: { color: "#ffffff", fontSize: 16, fontWeight: "800" },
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
    maxHeight: "80%",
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
    borderRadius: 12,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 15, color: "#0f172a" },
  emptyModalText: {
    textAlign: "center",
    color: "#94a3b8",
    fontSize: 15,
    paddingVertical: 32,
  },
  patientItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  patientItemName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0f172a",
  },
  patientItemSub: {
    fontSize: 13,
    color: "#64748b",
    marginTop: 2,
  },
});
