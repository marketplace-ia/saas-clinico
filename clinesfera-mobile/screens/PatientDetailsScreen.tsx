import React, { useState, useEffect, useCallback } from "react";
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
  Linking,
  RefreshControl,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";
type TabExpediente = "Notas" | "Datos" | "Archivos";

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
  tenant_id?: string | null;
}

interface NotaEvolucion {
  id: string;
  paciente_id: string;
  fecha?: string | null;
  subjetivo?: string | null;
  objetivo?: string | null;
  analisis?: string | null;
  plan?: string | null;
  creado_en?: string | null;
}

interface DocumentoClinico {
  id: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  categoria?: string | null;
  creado_el?: string | null;
}

interface HistoriaDinamicaResumen {
  id: string;
  respuestas_json: Record<string, string | boolean | string[]>;
  created_at: string;
}

interface PatientDetailsScreenProps {
  route: {
    params?: {
      paciente?: Paciente | null;
      session?: Session | null;
      userRole?: RolUsuario | null;
    };
  };
  navigation: {
    goBack: () => void;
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

function obtenerFechaLocalYYYYMMDD(): string {
  const ahora = new Date();
  const anio = ahora.getFullYear();
  const mes = String(ahora.getMonth() + 1).padStart(2, "0");
  const dia = String(ahora.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function formatearTamano(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function extraerNombreArchivo(storagePath: string): string {
  const partes = storagePath.split("/");
  const ultimo = partes[partes.length - 1] || "Documento";
  return ultimo.replace(/^\d+_/, "");
}

export default function PatientDetailsScreen({
  route,
  navigation,
}: PatientDetailsScreenProps) {
  const pacienteParam = route.params?.paciente ?? null;
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";

  const isMedico = userRole === "medico";
  const isSecretaria = userRole === "secretaria";
  const roleColumn: "medico_id" | "psicologo_id" = isMedico
    ? "medico_id"
    : "psicologo_id";
  const accentColor = getRoleAccent(userRole);
  const softBgColor = getRoleSoftBg(userRole);

  const isFocused = useIsFocused();

  const [sessionActiva, setSessionActiva] = useState<Session | null>(
    sessionParam,
  );
  const [activeTab, setActiveTab] = useState<TabExpediente>(
    isSecretaria ? "Datos" : "Notas",
  );
  const [paciente, setPaciente] = useState<Paciente | null>(pacienteParam);
  const [notas, setNotas] = useState<NotaEvolucion[]>([]);
  const [documentos, setDocumentos] = useState<DocumentoClinico[]>([]);
  const [consentimientosCount, setConsentimientosCount] = useState(0);
  const [historiasDinamicas, setHistoriasDinamicas] = useState<
    HistoriaDinamicaResumen[]
  >([]);

  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Modal de Nueva Nota SOAP
  const [modalVisible, setModalVisible] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [subiendoArchivo, setSubiendoArchivo] = useState(false);
  const [soapData, setSoapData] = useState({
    subjetivo: "",
    objetivo: "",
    analisis: "",
    plan: "",
  });

  const cargarDatosExpediente = useCallback(async () => {
    try {
      let currentSession = sessionParam;
      if (!currentSession?.user?.id) {
        const { data } = await supabase.auth.getSession();
        currentSession = data.session;
      }
      setSessionActiva(currentSession);

      let pacienteActual = pacienteParam;

      if (pacienteParam?.id) {
        const { data: pacienteFresco } = await supabase
          .from("pacientes")
          .select("*")
          .eq("id", pacienteParam.id)
          .maybeSingle();

        if (pacienteFresco) {
          pacienteActual = pacienteFresco as Paciente;
        }
      } else if (currentSession?.user?.id && !isSecretaria) {
        const { data: ultimoPaciente } = await supabase
          .from("pacientes")
          .select("*")
          .eq(roleColumn, currentSession.user.id)
          .order("creado_en", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (ultimoPaciente) {
          pacienteActual = ultimoPaciente as Paciente;
        }
      }

      setPaciente(pacienteActual);

      if (!pacienteActual?.id || isSecretaria) {
        return;
      }

      const [resNotas, resDocs, resCI, resDinamicas] = await Promise.all([
        supabase
          .from("notas_evolucion")
          .select("*")
          .eq("paciente_id", pacienteActual.id)
          .order("creado_en", { ascending: false }),
        supabase
          .from("documentos_clinicos")
          .select("*")
          .eq("paciente_id", pacienteActual.id)
          .order("creado_el", { ascending: false }),
        supabase
          .from("consentimientos_firmados")
          .select("id", { count: "exact", head: true })
          .eq("paciente_id", pacienteActual.id),
        supabase
          .from("historias_dinamicas_pacientes")
          .select("id, respuestas_json, created_at")
          .eq("paciente_id", pacienteActual.id)
          .order("created_at", { ascending: false }),
      ]);

      if (!resNotas.error && resNotas.data) {
        setNotas(resNotas.data as NotaEvolucion[]);
      }
      if (!resDocs.error && resDocs.data) {
        setDocumentos(resDocs.data as DocumentoClinico[]);
      }
      if (typeof resCI.count === "number") {
        setConsentimientosCount(resCI.count);
      }
      if (!resDinamicas.error && resDinamicas.data) {
        setHistoriasDinamicas(resDinamicas.data as HistoriaDinamicaResumen[]);
      }
    } catch (error) {
      console.error("Error al cargar expediente:", error);
    } finally {
      setCargando(false);
      setRefreshing(false);
    }
  }, [pacienteParam, sessionParam, isSecretaria, roleColumn]);

  useEffect(() => {
    if (isFocused) {
      cargarDatosExpediente();
    }
  }, [isFocused, cargarDatosExpediente]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarDatosExpediente();
  };

  const guardarNotaSOAP = async () => {
    if (
      !soapData.subjetivo.trim() &&
      !soapData.objetivo.trim() &&
      !soapData.analisis.trim() &&
      !soapData.plan.trim()
    ) {
      Alert.alert(
        "Nota vacía",
        "Por favor completa al menos un campo de la nota SOAP.",
      );
      return;
    }

    if (!paciente?.id || !sessionActiva?.user?.id) {
      Alert.alert("Error", "No se pudo identificar el paciente o tu sesión.");
      return;
    }

    setGuardando(true);
    try {
      const { error } = await supabase.from("notas_evolucion").insert([
        {
          paciente_id: paciente.id,
          [roleColumn]: sessionActiva.user.id,
          subjetivo: soapData.subjetivo.trim() || null,
          objetivo: soapData.objetivo.trim() || null,
          analisis: soapData.analisis.trim() || null,
          plan: soapData.plan.trim() || null,
          fecha: obtenerFechaLocalYYYYMMDD(),
        },
      ]);

      if (error) throw error;

      setSoapData({ subjetivo: "", objetivo: "", analisis: "", plan: "" });
      setModalVisible(false);
      cargarDatosExpediente();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo guardar la nota de evolución.";
      Alert.alert("Error", msg);
    } finally {
      setGuardando(false);
    }
  };

  const subirDocumentoClinico = async () => {
    if (!paciente?.id || !sessionActiva?.user?.id) return;

    try {
      const resultado = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*"],
        copyToCacheDirectory: true,
      });

      if (resultado.canceled || !resultado.assets?.[0]) return;

      const archivo = resultado.assets[0];
      const maxBytes = 10 * 1024 * 1024; // 10MB
      if (archivo.size && archivo.size > maxBytes) {
        Alert.alert(
          "Archivo muy pesado",
          "El tamaño máximo permitido por archivo es de 10 MB.",
        );
        return;
      }

      setSubiendoArchivo(true);

      const response = await fetch(archivo.uri);
      const arrayBuffer = await response.arrayBuffer();

      const nombreSeguro = (archivo.name || "documento.pdf").replace(
        /[^a-zA-Z0-9._-]/g,
        "_",
      );
      const storagePath = `${sessionActiva.user.id}/${paciente.id}/${Date.now()}_${nombreSeguro}`;
      const mimeType = archivo.mimeType || "application/octet-stream";

      const { error: uploadError } = await supabase.storage
        .from("documentos_pacientes")
        .upload(storagePath, arrayBuffer, {
          contentType: mimeType,
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data: tu } = await supabase
        .from("tenant_users")
        .select("tenant_id")
        .eq("usuario_id", sessionActiva.user.id)
        .maybeSingle();

      const { error: dbError } = await supabase
        .from("documentos_clinicos")
        .insert([
          {
            tenant_id: paciente.tenant_id || tu?.tenant_id || null,
            paciente_id: paciente.id,
            [roleColumn]: sessionActiva.user.id,
            storage_path: storagePath,
            mime_type: mimeType,
            size_bytes: archivo.size || arrayBuffer.byteLength,
            categoria: mimeType.includes("pdf") ? "Documento PDF" : "Imagen",
          },
        ]);

      if (dbError) throw dbError;

      Alert.alert("Archivo subido", "El documento se guardó en la bóveda.");
      cargarDatosExpediente();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo subir el archivo.";
      Alert.alert("Error al subir", msg);
    } finally {
      setSubiendoArchivo(false);
    }
  };

  const abrirDocumento = async (doc: DocumentoClinico) => {
    try {
      const { data, error } = await supabase.storage
        .from("documentos_pacientes")
        .createSignedUrl(doc.storage_path, 300);

      if (error || !data?.signedUrl) {
        throw new Error(error?.message || "No se pudo generar el enlace.");
      }

      await Linking.openURL(data.signedUrl);
    } catch (err: unknown) {
      Alert.alert(
        "No se pudo abrir",
        err instanceof Error ? err.message : "Intenta nuevamente.",
      );
    }
  };

  const eliminarDocumento = (doc: DocumentoClinico) => {
    Alert.alert(
      "Eliminar archivo",
      `¿Deseas eliminar "${extraerNombreArchivo(doc.storage_path)}"?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: async () => {
            try {
              await supabase.storage
                .from("documentos_pacientes")
                .remove([doc.storage_path]);
              const { error } = await supabase
                .from("documentos_clinicos")
                .delete()
                .eq("id", doc.id);
              if (error) throw error;
              cargarDatosExpediente();
            } catch (err: unknown) {
              Alert.alert(
                "Error",
                err instanceof Error
                  ? err.message
                  : "No se pudo eliminar el documento.",
              );
            }
          },
        },
      ],
    );
  };

  const abrirWhatsApp = () => {
    const digitos = (paciente?.telefono || "").replace(/\D/g, "");
    if (!digitos) {
      Alert.alert(
        "Sin Teléfono",
        "Este paciente no tiene un número de teléfono registrado.",
      );
      return;
    }
    const url = `https://wa.me/${digitos}`;
    Linking.openURL(url).catch(() =>
      Alert.alert("Error", "No se pudo abrir WhatsApp en este dispositivo."),
    );
  };

  const nombreCompletoPaciente = paciente
    ? `${paciente.nombres || ""} ${paciente.apellidos || ""}`.trim() ||
      paciente.nombre_completo ||
      "Paciente"
    : "Paciente";

  const getIniciales = (nombre: string) => {
    const limpio = nombre.trim();
    if (!limpio) return "PA";
    const partes = limpio.split(/\s+/);
    if (partes.length >= 2) {
      return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
    }
    return limpio.substring(0, 2).toUpperCase();
  };

  const formatearFecha = (fecha?: string | null) => {
    if (!fecha) return "";
    const d = new Date(fecha);
    if (Number.isNaN(d.getTime())) return fecha;
    return d.toLocaleDateString("es-ES", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  if (cargando) {
    return (
      <SafeAreaView
        style={[
          styles.safeArea,
          { justifyContent: "center", alignItems: "center" },
        ]}
      >
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color={accentColor} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.container}>
        {/* HEADER */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="arrow-back" size={22} color="#0f172a" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Expediente Clínico</Text>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={onRefresh}
            activeOpacity={0.7}
          >
            <Ionicons name="refresh" size={20} color={accentColor} />
          </TouchableOpacity>
        </View>

        {/* TARJETA DE PERFIL */}
        {paciente && (
          <View style={styles.profileSection}>
            <View
              style={[
                styles.avatar,
                { backgroundColor: softBgColor, borderColor: accentColor },
              ]}
            >
              <Text style={[styles.avatarText, { color: accentColor }]}>
                {getIniciales(nombreCompletoPaciente)}
              </Text>
            </View>
            <View style={styles.profileInfo}>
              <Text style={styles.patientName} numberOfLines={1}>
                {nombreCompletoPaciente}
              </Text>
              <Text style={styles.patientDetails} numberOfLines={1}>
                {paciente.email || "Sin correo registrado"}
              </Text>
              <Text style={styles.patientDetails} numberOfLines={1}>
                {paciente.telefono || "Sin teléfono"}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.contactButton}
              activeOpacity={0.8}
              onPress={abrirWhatsApp}
            >
              <Ionicons name="logo-whatsapp" size={22} color="#10b981" />
            </TouchableOpacity>
          </View>
        )}

        {/* ACCIONES RÁPIDAS DEL EXPEDIENTE */}
        {paciente && (
          <View style={styles.quickActionsRow}>
            {!isSecretaria && (
              <TouchableOpacity
                style={[styles.quickBtn, { backgroundColor: softBgColor }]}
                onPress={() =>
                  navigation.navigate("HistoriaClinica", {
                    paciente,
                    session: sessionActiva,
                    userRole,
                  })
                }
              >
                <Ionicons
                  name="document-text-outline"
                  size={17}
                  color={accentColor}
                />
                <Text style={[styles.quickBtnText, { color: accentColor }]}>
                  {isMedico ? "Historia / HCU" : "Anamnesis"}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.quickBtn, { backgroundColor: "#f1f5f9" }]}
              onPress={() =>
                navigation.navigate("NuevaCita", {
                  session: sessionActiva,
                  userRole,
                  pacientePreseleccionado: paciente,
                })
              }
            >
              <Ionicons name="calendar-outline" size={17} color="#0f172a" />
              <Text style={[styles.quickBtnText, { color: "#0f172a" }]}>
                Agendar Cita
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* PESTAÑAS */}
        <View style={styles.tabsContainer}>
          {(["Notas", "Datos", "Archivos"] as TabExpediente[]).map((tab) => {
            const activo = activeTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[
                  styles.tab,
                  activo && {
                    backgroundColor: softBgColor,
                    borderColor: accentColor,
                  },
                ]}
                onPress={() => setActiveTab(tab)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabText,
                    activo && { color: accentColor, fontWeight: "800" },
                  ]}
                >
                  {tab}
                  {tab === "Notas" && !isSecretaria ? ` (${notas.length})` : ""}
                  {tab === "Archivos" && !isSecretaria
                    ? ` (${documentos.length})`
                    : ""}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* CONTENIDO DINÁMICO */}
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
          {/* TAB: DATOS */}
          {activeTab === "Datos" && paciente && (
            <View style={{ gap: 14 }}>
              <View style={styles.card}>
                <View style={styles.sectionHeader}>
                  <Ionicons
                    name="person-outline"
                    size={20}
                    color={accentColor}
                  />
                  <Text style={styles.sectionTitle}>Información Personal</Text>
                </View>
                <Text style={styles.bodyText}>
                  <Text style={styles.bodyLabel}>ID / Cédula: </Text>
                  {paciente.identificacion || "No registrada"}
                </Text>
                <Text style={styles.bodyText}>
                  <Text style={styles.bodyLabel}>Fecha de nacimiento: </Text>
                  {formatearFecha(paciente.fecha_nacimiento) || "No registrada"}
                </Text>
                <Text style={styles.bodyText}>
                  <Text style={styles.bodyLabel}>Ingreso: </Text>
                  {formatearFecha(paciente.creado_en) || "Reciente"}
                </Text>
                <Text style={styles.bodyText}>
                  <Text style={styles.bodyLabel}>Estado: </Text>
                  {(paciente.estado || "activo").toLowerCase() === "activo"
                    ? "Activo"
                    : paciente.estado}
                </Text>
              </View>

              {!isSecretaria && (
                <View style={styles.card}>
                  <View style={styles.sectionHeader}>
                    <Ionicons
                      name="shield-checkmark-outline"
                      size={20}
                      color={accentColor}
                    />
                    <Text style={styles.sectionTitle}>
                      Onboarding Pre-Consulta
                    </Text>
                  </View>
                  <Text style={styles.bodyText}>
                    <Text style={styles.bodyLabel}>
                      Consentimientos firmados:{" "}
                    </Text>
                    {consentimientosCount > 0
                      ? `${consentimientosCount} registrado(s)`
                      : "Ninguno registrado"}
                  </Text>
                  <Text style={styles.bodyText}>
                    <Text style={styles.bodyLabel}>
                      Fichas dinámicas completadas:{" "}
                    </Text>
                    {historiasDinamicas.length > 0
                      ? `${historiasDinamicas.length} completada(s)`
                      : "Ninguna registrada"}
                  </Text>

                  {historiasDinamicas.length > 0 && (
                    <View style={styles.dynamicAnswersBox}>
                      <Text style={styles.dynamicAnswersTitle}>
                        Última ficha (
                        {formatearFecha(historiasDinamicas[0].created_at)})
                      </Text>
                      {Object.entries(
                        historiasDinamicas[0].respuestas_json || {},
                      ).map(([clave, valor]) => (
                        <Text key={clave} style={styles.dynamicAnswerLine}>
                          •{" "}
                          {typeof valor === "boolean"
                            ? valor
                              ? "Sí"
                              : "No"
                            : Array.isArray(valor)
                              ? valor.join(", ")
                              : String(valor)}
                        </Text>
                      ))}
                    </View>
                  )}
                </View>
              )}
            </View>
          )}

          {/* TAB: NOTAS SOAP */}
          {activeTab === "Notas" &&
            (isSecretaria ? (
              <View style={styles.privacyBox}>
                <Ionicons
                  name="lock-closed-outline"
                  size={40}
                  color="#94a3b8"
                />
                <Text style={styles.privacyTitle}>
                  Acceso Clínico Restringido
                </Text>
                <Text style={styles.privacyText}>
                  Las notas de evolución solo son visibles para el especialista
                  tratante por confidencialidad clínica.
                </Text>
              </View>
            ) : (
              <View>
                <TouchableOpacity
                  style={[
                    styles.addButton,
                    { backgroundColor: accentColor, shadowColor: accentColor },
                  ]}
                  activeOpacity={0.85}
                  onPress={() => setModalVisible(true)}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={22}
                    color="#ffffff"
                  />
                  <Text style={styles.addButtonText}>
                    Redactar Nueva Nota SOAP
                  </Text>
                </TouchableOpacity>

                {notas.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <Ionicons
                      name="document-text-outline"
                      size={44}
                      color="#cbd5e1"
                    />
                    <Text style={styles.emptyText}>
                      No hay notas de evolución para este paciente.
                    </Text>
                  </View>
                ) : (
                  notas.map((nota) => (
                    <View key={nota.id} style={styles.noteCard}>
                      <View style={styles.noteHeader}>
                        <View style={styles.noteDateContainer}>
                          <Ionicons
                            name="calendar-outline"
                            size={14}
                            color="#64748b"
                          />
                          <Text style={styles.noteDate}>
                            {formatearFecha(nota.fecha || nota.creado_en)}
                          </Text>
                        </View>
                        <Ionicons
                          name="bookmark"
                          size={17}
                          color={accentColor}
                        />
                      </View>

                      {nota.subjetivo ? (
                        <Text style={styles.soapSection}>
                          <Text
                            style={[styles.soapTitle, { color: accentColor }]}
                          >
                            S:{" "}
                          </Text>
                          {nota.subjetivo}
                        </Text>
                      ) : null}
                      {nota.objetivo ? (
                        <Text style={styles.soapSection}>
                          <Text
                            style={[styles.soapTitle, { color: accentColor }]}
                          >
                            O:{" "}
                          </Text>
                          {nota.objetivo}
                        </Text>
                      ) : null}
                      {nota.analisis ? (
                        <Text style={styles.soapSection}>
                          <Text
                            style={[styles.soapTitle, { color: accentColor }]}
                          >
                            A:{" "}
                          </Text>
                          {nota.analisis}
                        </Text>
                      ) : null}
                      {nota.plan ? (
                        <Text style={styles.soapSection}>
                          <Text
                            style={[styles.soapTitle, { color: accentColor }]}
                          >
                            P:{" "}
                          </Text>
                          {nota.plan}
                        </Text>
                      ) : null}
                    </View>
                  ))
                )}
              </View>
            ))}

          {/* TAB: ARCHIVOS (BÓVEDA DE DOCUMENTOS CLÍNICOS) */}
          {activeTab === "Archivos" &&
            (isSecretaria ? (
              <View style={styles.privacyBox}>
                <Ionicons
                  name="lock-closed-outline"
                  size={40}
                  color="#94a3b8"
                />
                <Text style={styles.privacyTitle}>
                  Bóveda Clínica Restringida
                </Text>
                <Text style={styles.privacyText}>
                  Los exámenes y documentos clínicos solo pueden ser gestionados
                  por el profesional tratante.
                </Text>
              </View>
            ) : (
              <View>
                <TouchableOpacity
                  style={[
                    styles.addButton,
                    { backgroundColor: accentColor, shadowColor: accentColor },
                    subiendoArchivo && { opacity: 0.65 },
                  ]}
                  activeOpacity={0.85}
                  onPress={subirDocumentoClinico}
                  disabled={subiendoArchivo}
                >
                  {subiendoArchivo ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <>
                      <Ionicons
                        name="cloud-upload-outline"
                        size={22}
                        color="#ffffff"
                      />
                      <Text style={styles.addButtonText}>
                        Subir PDF o Imagen Clínica
                      </Text>
                    </>
                  )}
                </TouchableOpacity>

                {documentos.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <Ionicons
                      name="folder-open-outline"
                      size={44}
                      color="#cbd5e1"
                    />
                    <Text style={styles.emptyText}>
                      No hay archivos en la bóveda de este paciente.
                    </Text>
                  </View>
                ) : (
                  documentos.map((doc) => {
                    const esPdf = (doc.mime_type || "").includes("pdf");
                    return (
                      <View key={doc.id} style={styles.docCard}>
                        <TouchableOpacity
                          style={styles.docMain}
                          onPress={() => abrirDocumento(doc)}
                          activeOpacity={0.75}
                        >
                          <View
                            style={[
                              styles.docIconBox,
                              { backgroundColor: softBgColor },
                            ]}
                          >
                            <Ionicons
                              name={
                                esPdf
                                  ? "document-text-outline"
                                  : "image-outline"
                              }
                              size={22}
                              color={accentColor}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.docName} numberOfLines={1}>
                              {extraerNombreArchivo(doc.storage_path)}
                            </Text>
                            <Text style={styles.docMeta}>
                              {doc.categoria || (esPdf ? "PDF" : "Imagen")} •{" "}
                              {formatearTamano(doc.size_bytes)} •{" "}
                              {formatearFecha(doc.creado_el)}
                            </Text>
                          </View>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.docDeleteBtn}
                          onPress={() => eliminarDocumento(doc)}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={18}
                            color="#ef4444"
                          />
                        </TouchableOpacity>
                      </View>
                    );
                  })
                )}
              </View>
            ))}

          <View style={styles.bottomSpacer} />
        </ScrollView>

        {/* MODAL EMERGENTE PARA REDACTAR NOTA SOAP */}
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
                <Text style={styles.modalTitle}>Nueva Nota SOAP</Text>
                <TouchableOpacity
                  onPress={() => setModalVisible(false)}
                  style={styles.iconButtonSmall}
                >
                  <Ionicons name="close" size={20} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={styles.inputLabel}>
                  Subjetivo (Lo que refiere el paciente)
                </Text>
                <TextInput
                  style={styles.textInputArea}
                  placeholder="Ej. Paciente refiere síntomas o motivo de seguimiento..."
                  placeholderTextColor="#94a3b8"
                  multiline
                  numberOfLines={3}
                  value={soapData.subjetivo}
                  onChangeText={(text) =>
                    setSoapData({ ...soapData, subjetivo: text })
                  }
                />

                <Text style={styles.inputLabel}>
                  Objetivo (Observaciones clínicas / exploración)
                </Text>
                <TextInput
                  style={styles.textInputArea}
                  placeholder="Ej. Hallazgos clínicos, conducta, signos..."
                  placeholderTextColor="#94a3b8"
                  multiline
                  numberOfLines={3}
                  value={soapData.objetivo}
                  onChangeText={(text) =>
                    setSoapData({ ...soapData, objetivo: text })
                  }
                />

                <Text style={styles.inputLabel}>
                  Análisis (Impresión diagnóstica / avance)
                </Text>
                <TextInput
                  style={styles.textInputArea}
                  placeholder="Ej. Evolución clínica y valoración..."
                  placeholderTextColor="#94a3b8"
                  multiline
                  numberOfLines={3}
                  value={soapData.analisis}
                  onChangeText={(text) =>
                    setSoapData({ ...soapData, analisis: text })
                  }
                />

                <Text style={styles.inputLabel}>
                  Plan (Indicaciones y próximos pasos)
                </Text>
                <TextInput
                  style={styles.textInputArea}
                  placeholder="Ej. Tratamiento, tareas o control próximo..."
                  placeholderTextColor="#94a3b8"
                  multiline
                  numberOfLines={3}
                  value={soapData.plan}
                  onChangeText={(text) =>
                    setSoapData({ ...soapData, plan: text })
                  }
                />

                <TouchableOpacity
                  style={[
                    styles.primaryButton,
                    {
                      backgroundColor: accentColor,
                      shadowColor: accentColor,
                      marginTop: 8,
                      marginBottom: 24,
                    },
                    guardando && { opacity: 0.65 },
                  ]}
                  onPress={guardarNotaSOAP}
                  disabled={guardando}
                >
                  {guardando ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <>
                      <Ionicons name="save-outline" size={20} color="#ffffff" />
                      <Text style={styles.primaryButtonText}>Guardar Nota</Text>
                    </>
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
    paddingTop: 14,
    paddingBottom: 14,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  headerTitle: { fontSize: 19, fontWeight: "900", color: "#0f172a" },
  iconButton: {
    width: 40,
    height: 40,
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    justifyContent: "center",
    alignItems: "center",
  },
  iconButtonSmall: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
  },
  profileSection: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 18,
    backgroundColor: "#ffffff",
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
  },
  avatarText: { fontSize: 20, fontWeight: "900" },
  profileInfo: { flex: 1, marginLeft: 14, marginRight: 8 },
  patientName: {
    fontSize: 20,
    fontWeight: "900",
    color: "#0f172a",
  },
  patientDetails: { fontSize: 13, color: "#64748b", marginTop: 2 },
  contactButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#ecfdf5",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#a7f3d0",
  },
  quickActionsRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 20,
    paddingBottom: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  quickBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
  },
  quickBtnText: { fontSize: 13, fontWeight: "800" },
  tabsContainer: {
    flexDirection: "row",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    gap: 10,
  },
  tab: {
    flex: 1,
    paddingVertical: 11,
    alignItems: "center",
    borderRadius: 12,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  tabText: { fontSize: 13, fontWeight: "700", color: "#64748b" },
  contentContainer: { flex: 1, paddingHorizontal: 20 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
    gap: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  bodyText: { fontSize: 14, lineHeight: 22, color: "#334155", marginBottom: 6 },
  bodyLabel: { fontWeight: "700", color: "#0f172a" },
  dynamicAnswersBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  dynamicAnswersTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#475569",
    marginBottom: 6,
  },
  dynamicAnswerLine: {
    fontSize: 13,
    color: "#334155",
    lineHeight: 20,
  },
  addButton: {
    flexDirection: "row",
    paddingVertical: 15,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
    gap: 8,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  addButtonText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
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
  privacyBox: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 28,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  privacyTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0f172a",
    marginTop: 12,
  },
  privacyText: {
    fontSize: 13,
    color: "#64748b",
    textAlign: "center",
    lineHeight: 20,
    marginTop: 6,
  },
  noteCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 14,
  },
  noteHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    paddingBottom: 10,
  },
  noteDateContainer: { flexDirection: "row", alignItems: "center", gap: 6 },
  noteDate: { fontSize: 13, color: "#64748b", fontWeight: "700" },
  soapSection: {
    fontSize: 14,
    lineHeight: 21,
    color: "#334155",
    marginBottom: 7,
  },
  soapTitle: { fontWeight: "800" },
  docCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 12,
  },
  docMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  docIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  docName: { fontSize: 14, fontWeight: "800", color: "#0f172a" },
  docMeta: { fontSize: 12, color: "#64748b", marginTop: 3 },
  docDeleteBtn: {
    padding: 8,
    marginLeft: 8,
    backgroundColor: "#fef2f2",
    borderRadius: 10,
  },
  primaryButton: {
    flexDirection: "row",
    paddingVertical: 16,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryButtonText: { color: "#ffffff", fontSize: 16, fontWeight: "800" },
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
    maxHeight: "90%",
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
    marginBottom: 6,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  textInputArea: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 14,
    color: "#0f172a",
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 16,
    textAlignVertical: "top",
    minHeight: 88,
  },
});
