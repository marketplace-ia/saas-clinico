import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Alert,
  StatusBar,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";

interface NotaItem {
  id: string;
  titulo: string;
  contenido: string;
  color?: string | null;
  creado_en?: string | null;
}

interface NotasScreenProps {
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

interface PaletaNota {
  key: string;
  label: string;
  bg: string;
  border: string;
  dot: string;
}

const PALETA_NOTAS: PaletaNota[] = [
  {
    key: "bg-yellow-100",
    label: "Amarillo",
    bg: "#fef9c3",
    border: "#fde047",
    dot: "#eab308",
  },
  {
    key: "bg-blue-100",
    label: "Azul",
    bg: "#dbeafe",
    border: "#93c5fd",
    dot: "#3b82f6",
  },
  {
    key: "bg-emerald-100",
    label: "Verde",
    bg: "#d1fae5",
    border: "#6ee7b7",
    dot: "#10b981",
  },
  {
    key: "bg-rose-100",
    label: "Rosa",
    bg: "#ffe4e6",
    border: "#fda4af",
    dot: "#f43f5e",
  },
  {
    key: "bg-purple-100",
    label: "Violeta",
    bg: "#f3e8ff",
    border: "#d8b4fe",
    dot: "#a855f7",
  },
  {
    key: "bg-white",
    label: "Blanco",
    bg: "#ffffff",
    border: "#e2e8f0",
    dot: "#94a3b8",
  },
];

function resolverEstiloNota(colorRaw?: string | null): {
  bg: string;
  border: string;
} {
  const encontrado = PALETA_NOTAS.find((p) => p.key === colorRaw);
  if (encontrado) {
    return { bg: encontrado.bg, border: encontrado.border };
  }
  if (colorRaw && colorRaw.startsWith("#")) {
    return { bg: colorRaw, border: "#e2e8f0" };
  }
  return { bg: "#fef9c3", border: "#fde047" };
}

function formatearFecha(fechaStr?: string | null): string {
  if (!fechaStr) return "Reciente";
  const d = new Date(fechaStr);
  if (Number.isNaN(d.getTime())) return fechaStr;
  return d.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function NotasScreen({ route, navigation }: NotasScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const isMedico = userRole === "medico";
  const accentColor = isMedico ? "#0d9488" : "#4f46e5";

  const isFocused = useIsFocused();

  const [userId, setUserId] = useState<string | null>(
    sessionParam?.user?.id ?? null,
  );
  const [notas, setNotas] = useState<NotaItem[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [filtroColor, setFiltroColor] = useState<string>("todos");
  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Modal de creación / edición
  const [modalVisible, setModalVisible] = useState(false);
  const [notaEditandoId, setNotaEditandoId] = useState<string | null>(null);
  const [titulo, setTitulo] = useState("");
  const [contenido, setContenido] = useState("");
  const [colorSeleccionado, setColorSeleccionado] = useState("bg-yellow-100");
  const [guardando, setGuardando] = useState(false);

  const cargarNotas = useCallback(async () => {
    try {
      let currentSession = sessionParam;
      if (!currentSession?.user?.id) {
        const { data } = await supabase.auth.getSession();
        currentSession = data.session;
      }

      if (!currentSession?.user?.id) {
        setNotas([]);
        return;
      }

      const uid = currentSession.user.id;
      setUserId(uid);

      const { data, error } = isMedico
        ? await supabase
            .from("notas_medico")
            .select("id, titulo, contenido, color, creado_en")
            .eq("medico_id", uid)
            .order("creado_en", { ascending: false })
        : await supabase
            .from("notas_psicologo")
            .select("id, titulo, contenido, color, creado_en")
            .eq("psicologo_id", uid)
            .order("creado_en", { ascending: false });

      if (error) {
        console.error("Error cargando notas:", error.message);
      } else {
        setNotas((data as NotaItem[]) || []);
      }
    } catch (error) {
      console.error("Error cargando notas:", error);
    } finally {
      setCargando(false);
      setRefreshing(false);
    }
  }, [sessionParam, isMedico]);

  useEffect(() => {
    if (isFocused) {
      cargarNotas();
    }
  }, [isFocused, cargarNotas]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarNotas();
  };

  const abrirModalNueva = () => {
    setNotaEditandoId(null);
    setTitulo("");
    setContenido("");
    setColorSeleccionado("bg-yellow-100");
    setModalVisible(true);
  };

  const abrirModalEditar = (nota: NotaItem) => {
    setNotaEditandoId(nota.id);
    setTitulo(nota.titulo || "");
    setContenido(nota.contenido || "");
    setColorSeleccionado(nota.color || "bg-yellow-100");
    setModalVisible(true);
  };

  const guardarNota = async () => {
    const tituloLimpio = titulo.trim();
    const contenidoLimpio = contenido.trim();

    if (!tituloLimpio || !contenidoLimpio) {
      Alert.alert(
        "Campos requeridos",
        "Ingresa un título y el contenido de la nota.",
      );
      return;
    }

    if (!userId) {
      Alert.alert("Sesión no disponible", "Vuelve a iniciar sesión.");
      return;
    }

    setGuardando(true);
    try {
      if (notaEditandoId) {
        const { error } = isMedico
          ? await supabase
              .from("notas_medico")
              .update({
                titulo: tituloLimpio,
                contenido: contenidoLimpio,
                color: colorSeleccionado,
              })
              .eq("id", notaEditandoId)
          : await supabase
              .from("notas_psicologo")
              .update({
                titulo: tituloLimpio,
                contenido: contenidoLimpio,
                color: colorSeleccionado,
              })
              .eq("id", notaEditandoId);

        if (error) throw error;
      } else {
        const { error } = isMedico
          ? await supabase.from("notas_medico").insert([
              {
                medico_id: userId,
                titulo: tituloLimpio,
                contenido: contenidoLimpio,
                color: colorSeleccionado,
              },
            ])
          : await supabase.from("notas_psicologo").insert([
              {
                psicologo_id: userId,
                titulo: tituloLimpio,
                contenido: contenidoLimpio,
                color: colorSeleccionado,
              },
            ]);

        if (error) throw error;
      }

      setModalVisible(false);
      await cargarNotas();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo guardar la nota.";
      Alert.alert("Error", msg);
    } finally {
      setGuardando(false);
    }
  };

  const eliminarNota = (nota: NotaItem) => {
    Alert.alert(
      "Eliminar Nota",
      `¿Deseas eliminar "${nota.titulo}" permanentemente?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: async () => {
            try {
              const { error } = isMedico
                ? await supabase.from("notas_medico").delete().eq("id", nota.id)
                : await supabase
                    .from("notas_psicologo")
                    .delete()
                    .eq("id", nota.id);

              if (error) throw error;
              setNotas((prev) => prev.filter((n) => n.id !== nota.id));
            } catch (err: unknown) {
              Alert.alert(
                "Error",
                err instanceof Error
                  ? err.message
                  : "No se pudo eliminar la nota.",
              );
            }
          },
        },
      ],
    );
  };

  const copiarNota = async (nota: NotaItem) => {
    await Clipboard.setStringAsync(`${nota.titulo}\n\n${nota.contenido}`);
    Alert.alert("Copiada", "El contenido de la nota se copió al portapapeles.");
  };

  const notasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return notas.filter((n) => {
      const coincideColor =
        filtroColor === "todos" || (n.color || "bg-yellow-100") === filtroColor;
      const coincideTexto =
        !q ||
        `${n.titulo || ""} ${n.contenido || ""}`.toLowerCase().includes(q);
      return coincideColor && coincideTexto;
    });
  }, [notas, busqueda, filtroColor]);

  const renderNota = ({ item }: { item: NotaItem }) => {
    const estilo = resolverEstiloNota(item.color);
    return (
      <TouchableOpacity
        style={[
          styles.noteCard,
          { backgroundColor: estilo.bg, borderColor: estilo.border },
        ]}
        activeOpacity={0.82}
        onPress={() => abrirModalEditar(item)}
      >
        <View style={styles.noteHeader}>
          <Text style={styles.noteTitle} numberOfLines={2}>
            {item.titulo}
          </Text>
          <View style={styles.noteActions}>
            <TouchableOpacity
              style={styles.noteActionIcon}
              onPress={() => copiarNota(item)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="copy-outline" size={16} color="#475569" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.noteActionIcon}
              onPress={() => eliminarNota(item)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="trash-outline" size={16} color="#dc2626" />
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.noteContent} numberOfLines={5}>
          {item.contenido}
        </Text>

        <View style={styles.noteFooter}>
          <Ionicons name="time-outline" size={12} color="#64748b" />
          <Text style={styles.noteDate}>{formatearFecha(item.creado_en)}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.container}>
        {/* HEADER */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="arrow-back" size={22} color="#0f172a" />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Mis Notas</Text>
            <Text style={styles.headerSub}>
              {notas.length} nota(s) guardada(s)
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.newBtn, { backgroundColor: accentColor }]}
            onPress={abrirModalNueva}
            activeOpacity={0.85}
          >
            <Ionicons name="add" size={20} color="#ffffff" />
            <Text style={styles.newBtnText}>Nueva</Text>
          </TouchableOpacity>
        </View>

        {/* BUSCADOR Y FILTRO DE COLOR */}
        <View style={styles.filterBar}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color="#94a3b8" />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar por título o texto..."
              placeholderTextColor="#94a3b8"
              value={busqueda}
              onChangeText={setBusqueda}
            />
            {busqueda.length > 0 ? (
              <TouchableOpacity onPress={() => setBusqueda("")}>
                <Ionicons name="close-circle" size={18} color="#94a3b8" />
              </TouchableOpacity>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.colorFiltersScroll}
          >
            <TouchableOpacity
              style={[
                styles.colorFilterPill,
                filtroColor === "todos" && {
                  backgroundColor: accentColor,
                  borderColor: accentColor,
                },
              ]}
              onPress={() => setFiltroColor("todos")}
            >
              <Text
                style={[
                  styles.colorFilterText,
                  filtroColor === "todos" && { color: "#ffffff" },
                ]}
              >
                Todas
              </Text>
            </TouchableOpacity>

            {PALETA_NOTAS.map((p) => {
              const activo = filtroColor === p.key;
              return (
                <TouchableOpacity
                  key={p.key}
                  style={[
                    styles.colorFilterPill,
                    activo && {
                      backgroundColor: p.bg,
                      borderColor: p.dot,
                    },
                  ]}
                  onPress={() => setFiltroColor(p.key)}
                >
                  <View
                    style={[styles.colorDotSmall, { backgroundColor: p.dot }]}
                  />
                  <Text
                    style={[
                      styles.colorFilterText,
                      activo && { color: "#0f172a", fontWeight: "800" },
                    ]}
                  >
                    {p.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* LISTA DE NOTAS */}
        {cargando ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={accentColor} />
          </View>
        ) : notasFiltradas.length === 0 ? (
          <View style={styles.centerBox}>
            <Ionicons name="document-text-outline" size={56} color="#cbd5e1" />
            <Text style={styles.emptyTitle}>
              {notas.length === 0
                ? "Tu bloc de notas está vacío"
                : "Sin coincidencias"}
            </Text>
            <Text style={styles.emptySub}>
              {notas.length === 0
                ? "Guarda recordatorios clínicos, pendientes o apuntes rápidos de tus sesiones."
                : "Prueba con otro término o limpia el filtro de color."}
            </Text>
            {notas.length === 0 ? (
              <TouchableOpacity
                style={[styles.emptyCta, { backgroundColor: accentColor }]}
                onPress={abrirModalNueva}
              >
                <Text style={styles.emptyCtaText}>+ Crear primera nota</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          <FlatList
            data={notasFiltradas}
            keyExtractor={(item) => item.id}
            renderItem={renderNota}
            contentContainerStyle={styles.listContainer}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={accentColor}
              />
            }
          />
        )}

        {/* MODAL CREAR / EDITAR NOTA */}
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
                <Text style={styles.modalTitle}>
                  {notaEditandoId ? "Editar Nota" : "Nueva Nota"}
                </Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalVisible(false)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={styles.inputLabel}>Título *</Text>
                <TextInput
                  style={styles.input}
                  value={titulo}
                  onChangeText={setTitulo}
                  placeholder="Ej. Seguimiento caso clínico / Pendientes"
                  placeholderTextColor="#94a3b8"
                />

                <Text style={styles.inputLabel}>Contenido *</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={contenido}
                  onChangeText={setContenido}
                  multiline
                  textAlignVertical="top"
                  placeholder="Escribe tus apuntes aquí..."
                  placeholderTextColor="#94a3b8"
                />

                <Text style={styles.inputLabel}>Color de la Tarjeta</Text>
                <View style={styles.colorPickerRow}>
                  {PALETA_NOTAS.map((p) => {
                    const activo = colorSeleccionado === p.key;
                    return (
                      <TouchableOpacity
                        key={p.key}
                        style={[
                          styles.colorCircle,
                          { backgroundColor: p.bg, borderColor: p.dot },
                          activo && styles.colorCircleActive,
                        ]}
                        onPress={() => setColorSeleccionado(p.key)}
                      >
                        {activo ? (
                          <Ionicons
                            name="checkmark"
                            size={18}
                            color="#0f172a"
                          />
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    { backgroundColor: accentColor },
                    guardando && { opacity: 0.65 },
                  ]}
                  onPress={guardarNota}
                  disabled={guardando}
                >
                  {guardando ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitBtnText}>
                      {notaEditandoId ? "Guardar Cambios" : "Crear Nota"}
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
  headerTitle: { fontSize: 18, fontWeight: "900", color: "#0f172a" },
  headerSub: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748b",
    marginTop: 1,
  },
  newBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  newBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  filterBar: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: "#0f172a" },
  colorFiltersScroll: { gap: 8 },
  colorFilterPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  colorDotSmall: { width: 10, height: 10, borderRadius: 5 },
  colorFilterText: { fontSize: 12, fontWeight: "700", color: "#475569" },
  listContainer: { padding: 16, paddingBottom: 40 },
  noteCard: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  noteHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 8,
  },
  noteTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
  },
  noteActions: { flexDirection: "row", gap: 6 },
  noteActionIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.7)",
    justifyContent: "center",
    alignItems: "center",
  },
  noteContent: {
    fontSize: 14,
    color: "#334155",
    lineHeight: 21,
    marginBottom: 12,
  },
  noteFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  noteDate: { fontSize: 11, fontWeight: "700", color: "#64748b" },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 28,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
    marginTop: 12,
  },
  emptySub: {
    fontSize: 13,
    color: "#64748b",
    textAlign: "center",
    marginTop: 6,
    lineHeight: 20,
  },
  emptyCta: {
    marginTop: 18,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  emptyCtaText: { color: "#ffffff", fontSize: 14, fontWeight: "800" },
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
    marginBottom: 18,
  },
  modalTitle: { fontSize: 20, fontWeight: "900", color: "#0f172a" },
  modalCloseBtn: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
  },
  inputLabel: {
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
  textArea: { minHeight: 130 },
  colorPickerRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 20,
    marginTop: 4,
  },
  colorCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  colorCircleActive: {
    borderWidth: 3,
  },
  submitBtn: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: "center",
    marginBottom: 14,
  },
  submitBtnText: { color: "#ffffff", fontSize: 15, fontWeight: "900" },
});
