import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";

interface MensajeChat {
  id: string;
  remitente: "usuario" | "asistente";
  texto: string;
  hora: string;
  esError?: boolean;
}

interface PacienteSimple {
  id: string;
  nombres?: string | null;
  apellidos?: string | null;
  nombre_completo?: string | null;
}

interface ContextoPaciente {
  id: string;
  alias: string;
  resumenClinico: string;
}

interface CopilotoIAScreenProps {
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

const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || "https://saas-clinico-2ge6.vercel.app"
).replace(/\/$/, "");

const PROMPTS_MEDICO = [
  {
    label: "Nota SOAP",
    prompt:
      "Ayúdame a redactar una nota de evolución médica en formato SOAP clara y concisa con los siguientes datos: ",
  },
  {
    label: "Dx diferencial",
    prompt:
      "Plantea posibles diagnósticos diferenciales y signos de alarma a descartar para este cuadro clínico: ",
  },
  {
    label: "Indicaciones paciente",
    prompt:
      "Redacta indicaciones claras y fáciles de entender para entregar al paciente sobre: ",
  },
  {
    label: "Interconsulta",
    prompt:
      "Redacta un resumen clínico formal para derivación / interconsulta médica con estos antecedentes: ",
  },
];

const PROMPTS_PSICOLOGO = [
  {
    label: "Nota SOAP",
    prompt:
      "Ayúdame a estructurar una nota de evolución psicológica en formato SOAP a partir de estas observaciones de sesión: ",
  },
  {
    label: "Formulación de caso",
    prompt:
      "Sugiere una formulación clínica inicial (factores predisponentes, precipitantes y mantenedores) para este caso: ",
  },
  {
    label: "Plan terapéutico",
    prompt:
      "Propón objetivos terapéuticos medibles y técnicas basadas en evidencia para trabajar: ",
  },
  {
    label: "Psicoeducación",
    prompt:
      "Redacta un texto breve de psicoeducación y tareas entre sesiones para un paciente que presenta: ",
  },
];

function obtenerHoraActual(): string {
  const ahora = new Date();
  return ahora.toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function crearMensajeBienvenida(isMedico: boolean): MensajeChat {
  return {
    id: "welcome_msg",
    remitente: "asistente",
    hora: obtenerHoraActual(),
    texto: isMedico
      ? "Hola, soy tu Copiloto Clínico IA. Puedo ayudarte a redactar notas SOAP, sintetizar evoluciones, organizar diagnósticos diferenciales o preparar indicaciones claras para tus pacientes.\n\nEscribe tu consulta o elige un atajo abajo."
      : "Hola, soy tu Copiloto Clínico IA. Puedo ayudarte a estructurar notas SOAP, sintetizar sesiones, proponer objetivos terapéuticos o redactar material de psicoeducación.\n\nEscribe tu consulta o elige un atajo abajo.",
  };
}

export default function CopilotoIAScreen({
  route,
  navigation,
}: CopilotoIAScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const isMedico = userRole === "medico";
  const accentColor = isMedico ? "#0d9488" : "#4f46e5";
  const softBgColor = isMedico ? "#ccfbf1" : "#e0e7ff";
  const promptsSugeridos = isMedico ? PROMPTS_MEDICO : PROMPTS_PSICOLOGO;

  const flatListRef = useRef<FlatList<MensajeChat>>(null);

  const [sessionActiva, setSessionActiva] = useState<Session | null>(
    sessionParam,
  );
  const [mensajes, setMensajes] = useState<MensajeChat[]>(() => [
    crearMensajeBienvenida(isMedico),
  ]);
  const [entrada, setEntrada] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [guardandoNotaId, setGuardandoNotaId] = useState<string | null>(null);

  // Contexto opcional de paciente
  const [contextoPaciente, setContextoPaciente] =
    useState<ContextoPaciente | null>(null);
  const [modalPacientes, setModalPacientes] = useState(false);
  const [pacientes, setPacientes] = useState<PacienteSimple[]>([]);
  const [busquedaPaciente, setBusquedaPaciente] = useState("");
  const [cargandoPacientes, setCargandoPacientes] = useState(false);
  const [cargandoContexto, setCargandoContexto] = useState(false);

  const resolverSesion = useCallback(async (): Promise<Session | null> => {
    if (sessionActiva?.user?.id) return sessionActiva;
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      setSessionActiva(data.session);
      return data.session;
    }
    return null;
  }, [sessionActiva]);

  useEffect(() => {
    resolverSesion();
  }, [resolverSesion]);

  const scrollAlFinal = () => {
    setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  const abrirSelectorPacientes = async () => {
    setModalPacientes(true);
    setCargandoPacientes(true);
    try {
      const ses = await resolverSesion();
      const uid = ses?.user?.id;
      if (!uid) return;

      const { data, error } = isMedico
        ? await supabase
            .from("pacientes")
            .select("id, nombres, apellidos, nombre_completo")
            .eq("medico_id", uid)
            .order("apellidos", { ascending: true })
        : await supabase
            .from("pacientes")
            .select("id, nombres, apellidos, nombre_completo")
            .eq("psicologo_id", uid)
            .order("apellidos", { ascending: true });

      if (!error && data) {
        setPacientes(data as PacienteSimple[]);
      }
    } catch (error) {
      console.error("Error cargando pacientes para copiloto:", error);
    } finally {
      setCargandoPacientes(false);
    }
  };

  const vincularContextoPaciente = async (pac: PacienteSimple) => {
    setModalPacientes(false);
    setBusquedaPaciente("");
    setCargandoContexto(true);

    try {
      const nombreCompleto =
        `${pac.nombres || ""} ${pac.apellidos || ""}`.trim() ||
        pac.nombre_completo ||
        "Paciente";
      const iniciales = nombreCompleto
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => `${p.charAt(0).toUpperCase()}.`)
        .join(" ");

      const { data: hc } = await supabase
        .from("historias_clinicas")
        .select(
          "motivo_consulta, antecedentes, evaluacion, plan_tratamiento, actualizado_en",
        )
        .eq("paciente_id", pac.id)
        .order("actualizado_en", { ascending: false })
        .limit(1)
        .maybeSingle();

      const partesResumen: string[] = [];
      if (hc?.motivo_consulta) {
        partesResumen.push(`Motivo de consulta: ${hc.motivo_consulta}`);
      }
      if (hc?.antecedentes) {
        partesResumen.push(`Antecedentes: ${hc.antecedentes}`);
      }
      if (hc?.evaluacion) {
        partesResumen.push(`Evaluación: ${hc.evaluacion}`);
      }
      if (hc?.plan_tratamiento) {
        partesResumen.push(`Plan actual: ${hc.plan_tratamiento}`);
      }

      setContextoPaciente({
        id: pac.id,
        alias: `${nombreCompleto.split(" ")[0]} (${iniciales})`,
        resumenClinico:
          partesResumen.length > 0
            ? partesResumen.join(" | ")
            : "Paciente sin historia clínica registrada aún.",
      });
    } catch (error) {
      console.error("Error cargando contexto clínico:", error);
      Alert.alert(
        "Aviso",
        "No se pudo cargar el resumen clínico del paciente.",
      );
    } finally {
      setCargandoContexto(false);
    }
  };

  const enviarMensaje = async () => {
    const textoLimpio = entrada.trim();
    if (!textoLimpio || enviando) return;

    const mensajeUsuario: MensajeChat = {
      id: `user_${Date.now()}`,
      remitente: "usuario",
      texto: textoLimpio,
      hora: obtenerHoraActual(),
    };

    const historialPrevio = mensajes
      .filter((m) => m.id !== "welcome_msg" && !m.esError)
      .slice(-8)
      .map((m) => ({
        role: m.remitente === "usuario" ? "user" : "assistant",
        content: m.texto,
      }));

    setMensajes((prev) => [...prev, mensajeUsuario]);
    setEntrada("");
    setEnviando(true);
    scrollAlFinal();

    try {
      const ses = await resolverSesion();
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (ses?.access_token) {
        headers.Authorization = `Bearer ${ses.access_token}`;
      }

      const payload = {
        mensaje: textoLimpio,
        prompt: textoLimpio,
        rol: isMedico ? "medico" : "psicologo",
        especialidad: isMedico ? "medicina" : "psicologia",
        contexto_clinico: contextoPaciente?.resumenClinico || undefined,
        historial: historialPrevio,
        messages: [...historialPrevio, { role: "user", content: textoLimpio }],
      };

      const endpoints = [
        `${API_BASE_URL}/api/ia/copiloto`,
        `${API_BASE_URL}/api/copiloto`,
      ];

      let respuestaTexto = "";
      let ultimoError = "No se pudo conectar con el servicio de Copiloto IA.";

      for (const url of endpoints) {
        try {
          const res = await fetch(url, {
            method: "POST",
            headers,
            body: JSON.stringify(payload),
          });

          if (res.status === 404) {
            ultimoError =
              "El endpoint del Copiloto IA aún no está publicado en el servidor.";
            continue;
          }

          const rawText = await res.text();
          let data: Record<string, unknown> = {};
          try {
            data = JSON.parse(rawText) as Record<string, unknown>;
          } catch {
            if (res.ok && rawText.trim()) {
              respuestaTexto = rawText.trim();
              break;
            }
          }

          if (!res.ok) {
            ultimoError = String(
              data.error ||
                data.message ||
                `Error del servidor (${res.status}).`,
            );
            break;
          }

          const textoExtraido =
            data.respuesta ||
            data.reply ||
            data.content ||
            data.text ||
            data.message ||
            data.output;

          if (typeof textoExtraido === "string" && textoExtraido.trim()) {
            respuestaTexto = textoExtraido.trim();
            break;
          }
        } catch (netErr: unknown) {
          ultimoError =
            netErr instanceof Error
              ? netErr.message
              : "Error de red conectando con el Copiloto IA.";
        }
      }

      if (!respuestaTexto) {
        throw new Error(ultimoError);
      }

      setMensajes((prev) => [
        ...prev,
        {
          id: `ai_${Date.now()}`,
          remitente: "asistente",
          texto: respuestaTexto,
          hora: obtenerHoraActual(),
        },
      ]);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo obtener respuesta del Copiloto IA.";
      setMensajes((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          remitente: "asistente",
          texto: `No se pudo completar la consulta: ${msg}\n\nVerifica tu conexión o que la ruta /api/ia/copiloto esté desplegada en Vercel.`,
          hora: obtenerHoraActual(),
          esError: true,
        },
      ]);
    } finally {
      setEnviando(false);
      scrollAlFinal();
    }
  };

  const copiarMensaje = async (texto: string) => {
    await Clipboard.setStringAsync(texto);
    Alert.alert("Copiado", "La respuesta se copió al portapapeles.");
  };

  const guardarComoNota = async (item: MensajeChat) => {
    const ses = await resolverSesion();
    const uid = ses?.user?.id;
    if (!uid) {
      Alert.alert("Sesión no disponible", "Vuelve a iniciar sesión.");
      return;
    }

    setGuardandoNotaId(item.id);
    try {
      const tituloNota = contextoPaciente
        ? `Copiloto IA • ${contextoPaciente.alias}`
        : `Copiloto IA • ${new Date().toLocaleDateString("es-ES")}`;

      const { error } = isMedico
        ? await supabase.from("notas_medico").insert([
            {
              medico_id: uid,
              titulo: tituloNota,
              contenido: item.texto,
              color: "bg-blue-100",
            },
          ])
        : await supabase.from("notas_psicologo").insert([
            {
              psicologo_id: uid,
              titulo: tituloNota,
              contenido: item.texto,
              color: "bg-purple-100",
            },
          ]);

      if (error) throw error;
      Alert.alert(
        "Guardado en Mis Notas",
        "La respuesta del Copiloto se guardó en tu bloc de notas.",
      );
    } catch (err: unknown) {
      Alert.alert(
        "Error",
        err instanceof Error
          ? err.message
          : "No se pudo guardar la nota en Supabase.",
      );
    } finally {
      setGuardandoNotaId(null);
    }
  };

  const limpiarChat = () => {
    Alert.alert(
      "Nueva conversación",
      "¿Deseas limpiar el historial actual del Copiloto IA?",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Limpiar",
          style: "destructive",
          onPress: () => {
            setMensajes([crearMensajeBienvenida(isMedico)]);
            setContextoPaciente(null);
          },
        },
      ],
    );
  };

  const pacientesFiltrados = pacientes.filter((p) => {
    const q = busquedaPaciente.trim().toLowerCase();
    if (!q) return true;
    const texto =
      `${p.nombres || ""} ${p.apellidos || ""} ${p.nombre_completo || ""}`.toLowerCase();
    return texto.includes(q);
  });

  const renderMensaje = ({ item }: { item: MensajeChat }) => {
    const esUsuario = item.remitente === "usuario";
    return (
      <View
        style={[
          styles.msgRow,
          esUsuario ? styles.msgRowUser : styles.msgRowAssistant,
        ]}
      >
        {!esUsuario ? (
          <View
            style={[
              styles.aiAvatar,
              {
                backgroundColor: item.esError ? "#fee2e2" : softBgColor,
              },
            ]}
          >
            <Ionicons
              name={item.esError ? "alert-circle-outline" : "sparkles"}
              size={15}
              color={item.esError ? "#dc2626" : accentColor}
            />
          </View>
        ) : null}

        <View
          style={[
            styles.bubble,
            esUsuario
              ? [styles.bubbleUser, { backgroundColor: accentColor }]
              : item.esError
                ? styles.bubbleError
                : styles.bubbleAssistant,
          ]}
        >
          <Text
            style={[
              styles.bubbleText,
              esUsuario && { color: "#ffffff" },
              item.esError && { color: "#991b1b" },
            ]}
          >
            {item.texto}
          </Text>

          <View style={styles.bubbleFooter}>
            <Text
              style={[
                styles.timeText,
                esUsuario && { color: "rgba(255,255,255,0.75)" },
              ]}
            >
              {item.hora}
            </Text>

            {!esUsuario && !item.esError && item.id !== "welcome_msg" ? (
              <View style={styles.msgActions}>
                <TouchableOpacity
                  style={styles.msgActionBtn}
                  onPress={() => copiarMensaje(item.texto)}
                >
                  <Ionicons name="copy-outline" size={14} color="#475569" />
                  <Text style={styles.msgActionText}>Copiar</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.msgActionBtn}
                  onPress={() => guardarComoNota(item)}
                  disabled={guardandoNotaId === item.id}
                >
                  {guardandoNotaId === item.id ? (
                    <ActivityIndicator size="small" color={accentColor} />
                  ) : (
                    <>
                      <Ionicons
                        name="bookmark-outline"
                        size={14}
                        color={accentColor}
                      />
                      <Text
                        style={[styles.msgActionText, { color: accentColor }]}
                      >
                        A Notas
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    );
  };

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
            <View style={styles.headerTitleRow}>
              <Ionicons name="sparkles" size={16} color={accentColor} />
              <Text style={styles.headerTitle}>Copiloto IA</Text>
            </View>
            <Text style={styles.headerSub}>Asistente de síntesis clínica</Text>
          </View>

          <TouchableOpacity style={styles.iconBtn} onPress={limpiarChat}>
            <Ionicons name="refresh-outline" size={20} color="#475569" />
          </TouchableOpacity>
        </View>

        {/* BARRA DE CONTEXTO DE PACIENTE */}
        <View style={styles.contextBar}>
          {cargandoContexto ? (
            <ActivityIndicator size="small" color={accentColor} />
          ) : contextoPaciente ? (
            <View
              style={[
                styles.contextActivePill,
                { backgroundColor: softBgColor },
              ]}
            >
              <Ionicons
                name="person-circle-outline"
                size={17}
                color={accentColor}
              />
              <Text
                style={[styles.contextActiveText, { color: accentColor }]}
                numberOfLines={1}
              >
                Contexto: {contextoPaciente.alias}
              </Text>
              <TouchableOpacity onPress={() => setContextoPaciente(null)}>
                <Ionicons name="close-circle" size={18} color={accentColor} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.contextAttachBtn}
              onPress={abrirSelectorPacientes}
            >
              <Ionicons
                name="person-add-outline"
                size={15}
                color={accentColor}
              />
              <Text style={[styles.contextAttachText, { color: accentColor }]}>
                Vincular contexto clínico de un paciente (anonimizado)
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* LISTA DE MENSAJES */}
        <FlatList
          ref={flatListRef}
          data={mensajes}
          keyExtractor={(item) => item.id}
          renderItem={renderMensaje}
          contentContainerStyle={styles.chatContent}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={scrollAlFinal}
          ListFooterComponent={
            enviando ? (
              <View style={styles.typingRow}>
                <ActivityIndicator size="small" color={accentColor} />
                <Text style={styles.typingText}>
                  Analizando y redactando respuesta...
                </Text>
              </View>
            ) : undefined
          }
        />

        {/* ATAJOS RÁPIDOS */}
        <View style={styles.promptsWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.promptsScroll}
          >
            {promptsSugeridos.map((p) => (
              <TouchableOpacity
                key={p.label}
                style={styles.promptChip}
                onPress={() => setEntrada(p.prompt)}
              >
                <Ionicons name="flash-outline" size={13} color={accentColor} />
                <Text style={styles.promptChipText}>{p.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* COMPOSER */}
        <View style={styles.composerWrap}>
          <Text style={styles.disclaimerText}>
            Herramienta de apoyo clínico: valida siempre criterios y
            diagnósticos.
          </Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.chatInput}
              value={entrada}
              onChangeText={setEntrada}
              placeholder="Describe el caso o pide un borrador SOAP..."
              placeholderTextColor="#94a3b8"
              multiline
              maxLength={2500}
            />
            <TouchableOpacity
              style={[
                styles.sendBtn,
                { backgroundColor: accentColor },
                (!entrada.trim() || enviando) && { opacity: 0.45 },
              ]}
              onPress={enviarMensaje}
              disabled={!entrada.trim() || enviando}
            >
              <Ionicons name="send" size={18} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </View>

        {/* MODAL SELECTOR DE PACIENTE */}
        <Modal
          visible={modalPacientes}
          animationType="slide"
          transparent
          onRequestClose={() => setModalPacientes(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Contexto Clínico</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalPacientes(false)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalSub}>
                Se enviará solo el resumen clínico (motivo, antecedentes, plan),
                sin cédula ni datos de contacto.
              </Text>

              <View style={styles.searchBox}>
                <Ionicons name="search" size={18} color="#94a3b8" />
                <TextInput
                  style={styles.searchInput}
                  value={busquedaPaciente}
                  onChangeText={setBusquedaPaciente}
                  placeholder="Buscar paciente..."
                  placeholderTextColor="#94a3b8"
                />
              </View>

              {cargandoPacientes ? (
                <ActivityIndicator
                  size="large"
                  color={accentColor}
                  style={{ marginVertical: 28 }}
                />
              ) : pacientesFiltrados.length === 0 ? (
                <Text style={styles.emptyModalText}>
                  No se encontraron pacientes.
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
                        style={styles.patientRow}
                        onPress={() => vincularContextoPaciente(item)}
                      >
                        <Text style={styles.patientRowName}>{nombre}</Text>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#ffffff" },
  container: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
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
  headerTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  headerTitle: { fontSize: 17, fontWeight: "900", color: "#0f172a" },
  headerSub: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#64748b",
    marginTop: 1,
  },
  contextBar: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    alignItems: "center",
  },
  contextAttachBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
  },
  contextAttachText: { fontSize: 12, fontWeight: "800" },
  contextActivePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    maxWidth: "100%",
  },
  contextActiveText: { fontSize: 12, fontWeight: "800", flexShrink: 1 },
  chatContent: { padding: 16, paddingBottom: 20, gap: 12 },
  msgRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  msgRowUser: { justifyContent: "flex-end" },
  msgRowAssistant: { justifyContent: "flex-start" },
  aiAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 4,
  },
  bubble: {
    maxWidth: "82%",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  bubbleUser: { borderBottomRightRadius: 4 },
  bubbleAssistant: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderBottomLeftRadius: 4,
  },
  bubbleError: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderBottomLeftRadius: 4,
  },
  bubbleText: { fontSize: 14, color: "#0f172a", lineHeight: 21 },
  bubbleFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 8,
  },
  timeText: { fontSize: 10, color: "#94a3b8", fontWeight: "600" },
  msgActions: { flexDirection: "row", gap: 8 },
  msgActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  msgActionText: { fontSize: 11, fontWeight: "800", color: "#475569" },
  typingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  typingText: { fontSize: 12.5, fontWeight: "600", color: "#64748b" },
  promptsWrap: {
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 8,
  },
  promptsScroll: { paddingHorizontal: 16, gap: 8 },
  promptChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  promptChipText: { fontSize: 12, fontWeight: "700", color: "#334155" },
  composerWrap: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: Platform.OS === "ios" ? 20 : 12,
  },
  disclaimerText: {
    fontSize: 10,
    color: "#94a3b8",
    textAlign: "center",
    marginBottom: 6,
  },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  chatInput: {
    flex: 1,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14.5,
    color: "#0f172a",
    maxHeight: 110,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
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
    maxHeight: "78%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  modalTitle: { fontSize: 19, fontWeight: "900", color: "#0f172a" },
  modalSub: {
    fontSize: 12.5,
    color: "#64748b",
    lineHeight: 18,
    marginBottom: 14,
  },
  modalCloseBtn: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: "#0f172a" },
  emptyModalText: {
    textAlign: "center",
    color: "#94a3b8",
    fontSize: 14,
    paddingVertical: 24,
  },
  patientRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  patientRowName: { fontSize: 15, fontWeight: "700", color: "#0f172a" },
});
