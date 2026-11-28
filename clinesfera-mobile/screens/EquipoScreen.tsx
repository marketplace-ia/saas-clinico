import React, { useState, useEffect, useCallback } from "react";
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
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  RefreshControl,
  Share,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";

interface SecretariaRow {
  id: string;
  nombre: string;
  correo: string;
  estado?: string | null;
  created_at?: string | null;
  psicologo_id?: string | null;
  medico_id?: string | null;
}

interface EquipoScreenProps {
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

function generarUuidV4(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function formatearFecha(fechaStr?: string | null): string {
  if (!fechaStr) return "Reciente";
  const d = new Date(fechaStr);
  if (Number.isNaN(d.getTime())) return fechaStr;
  return d.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function EquipoScreen({ route, navigation }: EquipoScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const isMedico = userRole === "medico";
  const accentColor = isMedico ? "#0d9488" : "#4f46e5";
  const softBgColor = isMedico ? "#ccfbf1" : "#e0e7ff";

  const isFocused = useIsFocused();

  const [userId, setUserId] = useState<string | null>(
    sessionParam?.user?.id ?? null,
  );
  const [equipo, setEquipo] = useState<SecretariaRow[]>([]);
  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);

  // Modal agregar / editar asistente
  const [modalVisible, setModalVisible] = useState(false);
  const [editandoItem, setEditandoItem] = useState<SecretariaRow | null>(null);
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [guardando, setGuardando] = useState(false);

  const cargarEquipo = useCallback(async () => {
    try {
      let currentSession = sessionParam;
      if (!currentSession?.user?.id) {
        const { data } = await supabase.auth.getSession();
        currentSession = data.session;
      }

      if (!currentSession?.user?.id) {
        setEquipo([]);
        return;
      }

      const uid = currentSession.user.id;
      setUserId(uid);

      const { data, error } = isMedico
        ? await supabase
            .from("perfil_secretaria")
            .select("*")
            .eq("medico_id", uid)
            .order("created_at", { ascending: false })
        : await supabase
            .from("perfil_secretaria")
            .select("*")
            .eq("psicologo_id", uid)
            .order("created_at", { ascending: false });

      if (error) {
        console.error("Error cargando equipo:", error.message);
      } else {
        setEquipo((data as SecretariaRow[]) || []);
      }
    } catch (error) {
      console.error("Error cargando equipo:", error);
    } finally {
      setCargando(false);
      setRefreshing(false);
    }
  }, [sessionParam, isMedico]);

  useEffect(() => {
    if (isFocused) {
      cargarEquipo();
    }
  }, [isFocused, cargarEquipo]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarEquipo();
  };

  const abrirModalNuevo = () => {
    setEditandoItem(null);
    setNombre("");
    setCorreo("");
    setModalVisible(true);
  };

  const abrirModalEditar = (item: SecretariaRow) => {
    setEditandoItem(item);
    setNombre(item.nombre || "");
    setCorreo(item.correo || "");
    setModalVisible(true);
  };

  const guardarMiembro = async () => {
    const nombreLimpio = nombre.trim();
    const correoLimpio = correo.trim().toLowerCase();

    if (!nombreLimpio || !correoLimpio) {
      Alert.alert(
        "Campos requeridos",
        "Ingresa el nombre y el correo electrónico del asistente.",
      );
      return;
    }

    if (!correoLimpio.includes("@") || !correoLimpio.includes(".")) {
      Alert.alert("Correo inválido", "Ingresa un correo electrónico válido.");
      return;
    }

    if (!userId) {
      Alert.alert("Sesión no disponible", "Vuelve a iniciar sesión.");
      return;
    }

    setGuardando(true);
    try {
      if (editandoItem) {
        const { error } = await supabase
          .from("perfil_secretaria")
          .update({
            nombre: nombreLimpio,
            correo: correoLimpio,
          })
          .eq("id", editandoItem.id);

        if (error) throw error;
        setModalVisible(false);
        await cargarEquipo();
        Alert.alert(
          "Datos actualizados",
          "La información del asistente fue guardada.",
        );
        return;
      }

      // 1. Asegurar registro en roles_usuarios con rol 'secretaria'
      const { data: rolExistente } = await supabase
        .from("roles_usuarios")
        .select("id, rol")
        .eq("correo", correoLimpio)
        .maybeSingle();

      if (!rolExistente) {
        await supabase.from("roles_usuarios").insert([
          {
            correo: correoLimpio,
            rol: "secretaria",
            nombre: nombreLimpio,
          },
        ]);
      } else if (rolExistente.rol === "paciente") {
        await supabase
          .from("roles_usuarios")
          .update({ rol: "secretaria", nombre: nombreLimpio })
          .eq("id", rolExistente.id);
      }

      // 2. Verificar si ya existe un perfil_secretaria con ese correo
      const { data: existente } = await supabase
        .from("perfil_secretaria")
        .select("*")
        .eq("correo", correoLimpio)
        .maybeSingle();

      let secretariaId = existente?.id as string | undefined;

      if (existente?.id) {
        const { error: errUpd } = isMedico
          ? await supabase
              .from("perfil_secretaria")
              .update({
                medico_id: userId,
                nombre: nombreLimpio,
                estado: "activo",
              })
              .eq("id", existente.id)
          : await supabase
              .from("perfil_secretaria")
              .update({
                psicologo_id: userId,
                nombre: nombreLimpio,
                estado: "activo",
              })
              .eq("id", existente.id);

        if (errUpd) throw errUpd;
      } else {
        const nuevoId = generarUuidV4();
        const { data: insertado, error: errIns } = isMedico
          ? await supabase
              .from("perfil_secretaria")
              .insert([
                {
                  id: nuevoId,
                  medico_id: userId,
                  nombre: nombreLimpio,
                  correo: correoLimpio,
                  estado: "activo",
                },
              ])
              .select("id")
              .single()
          : await supabase
              .from("perfil_secretaria")
              .insert([
                {
                  id: nuevoId,
                  psicologo_id: userId,
                  nombre: nombreLimpio,
                  correo: correoLimpio,
                  estado: "activo",
                },
              ])
              .select("id")
              .single();

        if (errIns) {
          if (errIns.code === "23503") {
            Alert.alert(
              "Cuenta pendiente de registro",
              `El correo ${correoLimpio} aún no tiene una cuenta activa en Clinesfera. Pide a tu asistente que se registre primero con ese correo (o créala desde el portal web) y luego vuelve aquí para vincularla en un toque.`,
            );
            setGuardando(false);
            return;
          }
          throw errIns;
        }
        secretariaId = insertado?.id;
      }

      // 3. Mantener sincronizada tabla pivote secretaria_psicologo si aplica
      if (!isMedico && secretariaId) {
        await supabase.from("secretaria_psicologo").upsert(
          {
            secretaria_id: secretariaId,
            psicologo_id: userId,
          },
          { onConflict: "secretaria_id,psicologo_id" },
        );
      }

      setModalVisible(false);
      await cargarEquipo();
      Alert.alert(
        "Asistente vinculado",
        `${nombreLimpio} ya forma parte de tu consultorio con acceso administrativo.`,
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo guardar el miembro del equipo.";
      Alert.alert("Error", msg);
    } finally {
      setGuardando(false);
    }
  };

  const cambiarEstado = async (item: SecretariaRow) => {
    const estaActivo = (item.estado || "activo").toLowerCase() === "activo";
    const nuevoEstado = estaActivo ? "inactivo" : "activo";

    setProcesandoId(item.id);
    try {
      const { error } = await supabase
        .from("perfil_secretaria")
        .update({ estado: nuevoEstado })
        .eq("id", item.id);

      if (error) throw error;

      setEquipo((prev) =>
        prev.map((m) => (m.id === item.id ? { ...m, estado: nuevoEstado } : m)),
      );
    } catch (err: unknown) {
      Alert.alert(
        "Error",
        err instanceof Error
          ? err.message
          : "No se pudo cambiar el estado del asistente.",
      );
    } finally {
      setProcesandoId(null);
    }
  };

  const desvincularMiembro = (item: SecretariaRow) => {
    Alert.alert(
      "Desvincular Asistente",
      `¿Deseas retirar a "${item.nombre}" (${item.correo}) de tu consultorio?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Desvincular",
          style: "destructive",
          onPress: async () => {
            setProcesandoId(item.id);
            try {
              if (!isMedico && userId) {
                await supabase
                  .from("secretaria_psicologo")
                  .delete()
                  .eq("secretaria_id", item.id)
                  .eq("psicologo_id", userId);
              }

              const { error } = isMedico
                ? await supabase
                    .from("perfil_secretaria")
                    .update({ medico_id: null, estado: "inactivo" })
                    .eq("id", item.id)
                : await supabase
                    .from("perfil_secretaria")
                    .update({ psicologo_id: null, estado: "inactivo" })
                    .eq("id", item.id);

              if (error) throw error;

              setEquipo((prev) => prev.filter((m) => m.id !== item.id));
            } catch (err: unknown) {
              Alert.alert(
                "Error",
                err instanceof Error
                  ? err.message
                  : "No se pudo desvincular al asistente.",
              );
            } finally {
              setProcesandoId(null);
            }
          },
        },
      ],
    );
  };

  const compartirInvitacion = async (item?: SecretariaRow) => {
    const mensaje = item
      ? `Hola ${item.nombre}, te he asignado acceso como asistente administrativo en Clinesfera con el correo ${item.correo}. Inicia sesión en la app o en la web de Clinesfera para gestionar agenda, pacientes y comprobantes.`
      : "Te invito a sumarte como asistente administrativo de mi consultorio en Clinesfera. Regístrate con tu correo y avísame para vincular tu acceso.";

    try {
      await Share.share({ message: mensaje });
    } catch {
      // Cancelado por usuario
    }
  };

  const renderMiembro = ({ item }: { item: SecretariaRow }) => {
    const activo = (item.estado || "activo").toLowerCase() === "activo";
    const ocupado = procesandoId === item.id;

    return (
      <View style={styles.memberCard}>
        <View style={styles.memberTop}>
          <View
            style={[
              styles.avatarCircle,
              { backgroundColor: activo ? softBgColor : "#f1f5f9" },
            ]}
          >
            <Text
              style={[
                styles.avatarLetter,
                { color: activo ? accentColor : "#94a3b8" },
              ]}
            >
              {(item.nombre || "S").charAt(0).toUpperCase()}
            </Text>
          </View>

          <View style={{ flex: 1, marginRight: 8 }}>
            <Text style={styles.memberName} numberOfLines={1}>
              {item.nombre}
            </Text>
            <Text style={styles.memberEmail} numberOfLines={1}>
              {item.correo}
            </Text>
            <Text style={styles.memberDate}>
              Vinculado: {formatearFecha(item.created_at)}
            </Text>
          </View>

          <View
            style={[
              styles.statusPill,
              { backgroundColor: activo ? "#dcfce7" : "#f1f5f9" },
            ]}
          >
            <Text
              style={[
                styles.statusPillText,
                { color: activo ? "#166534" : "#64748b" },
              ]}
            >
              {activo ? "Activo" : "Inactivo"}
            </Text>
          </View>
        </View>

        <View style={styles.memberActions}>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => cambiarEstado(item)}
            disabled={ocupado}
          >
            {ocupado ? (
              <ActivityIndicator size="small" color={accentColor} />
            ) : (
              <>
                <Ionicons
                  name={activo ? "pause-circle-outline" : "play-circle-outline"}
                  size={16}
                  color={accentColor}
                />
                <Text style={[styles.actionBtnText, { color: accentColor }]}>
                  {activo ? "Pausar" : "Activar"}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => abrirModalEditar(item)}
          >
            <Ionicons name="create-outline" size={16} color="#334155" />
            <Text style={styles.actionBtnTextDark}>Editar</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionBtn}
            onPress={async () => {
              await Clipboard.setStringAsync(item.correo);
              Alert.alert("Copiado", "Correo copiado al portapapeles.");
            }}
          >
            <Ionicons name="copy-outline" size={16} color="#334155" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => compartirInvitacion(item)}
          >
            <Ionicons name="share-social-outline" size={16} color="#334155" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, styles.deleteActionBtn]}
            onPress={() => desvincularMiembro(item)}
            disabled={ocupado}
          >
            <Ionicons name="trash-outline" size={16} color="#dc2626" />
          </TouchableOpacity>
        </View>
      </View>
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
            <Text style={styles.headerTitle}>Mi Equipo</Text>
            <Text style={styles.headerSub}>
              Secretarias y personal administrativo
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.addHeaderBtn, { backgroundColor: accentColor }]}
            onPress={abrirModalNuevo}
            activeOpacity={0.85}
          >
            <Ionicons name="person-add-outline" size={17} color="#ffffff" />
            <Text style={styles.addHeaderText}>Agregar</Text>
          </TouchableOpacity>
        </View>

        {cargando ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={accentColor} />
          </View>
        ) : (
          <FlatList
            data={equipo}
            keyExtractor={(item) => item.id}
            renderItem={renderMiembro}
            contentContainerStyle={styles.listContainer}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={accentColor}
              />
            }
            ListHeaderComponent={
              <View style={styles.permissionsCard}>
                <View style={styles.permHeader}>
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={20}
                    color={accentColor}
                  />
                  <Text style={styles.permTitle}>
                    Control de Privacidad Clínica
                  </Text>
                </View>

                <View style={styles.permRow}>
                  <Ionicons name="checkmark-circle" size={16} color="#16a34a" />
                  <Text style={styles.permText}>
                    <Text style={styles.permBold}>Acceso permitido:</Text>{" "}
                    Agenda de citas, registro de pacientes y validación de
                    pagos.
                  </Text>
                </View>

                <View style={styles.permRow}>
                  <Ionicons name="lock-closed" size={16} color="#dc2626" />
                  <Text style={styles.permText}>
                    <Text style={styles.permBold}>Bloqueado:</Text> Historia
                    Clínica (HCU), Notas SOAP, Bóveda clínica y Perfil SRI.
                  </Text>
                </View>
              </View>
            }
            ListEmptyComponent={
              <View style={styles.emptyCard}>
                <Ionicons name="people-outline" size={52} color="#cbd5e1" />
                <Text style={styles.emptyTitle}>Sin asistentes vinculados</Text>
                <Text style={styles.emptySub}>
                  Agrega una secretaria para delegar la agenda, el registro de
                  pacientes y el control de comprobantes.
                </Text>
                <TouchableOpacity
                  style={[styles.emptyCta, { backgroundColor: accentColor }]}
                  onPress={abrirModalNuevo}
                >
                  <Text style={styles.emptyCtaText}>+ Vincular Asistente</Text>
                </TouchableOpacity>
              </View>
            }
          />
        )}

        {/* MODAL AGREGAR / EDITAR ASISTENTE */}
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
                  {editandoItem ? "Editar Asistente" : "Vincular Asistente"}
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
                <Text style={styles.inputLabel}>Nombre Completo *</Text>
                <TextInput
                  style={styles.input}
                  value={nombre}
                  onChangeText={setNombre}
                  placeholder="Ej. Carolina Méndez"
                  placeholderTextColor="#94a3b8"
                />

                <Text style={styles.inputLabel}>Correo Electrónico *</Text>
                <TextInput
                  style={styles.input}
                  value={correo}
                  onChangeText={setCorreo}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="asistente@consultorio.com"
                  placeholderTextColor="#94a3b8"
                />

                {!editandoItem ? (
                  <View
                    style={[styles.tipBox, { backgroundColor: softBgColor }]}
                  >
                    <Ionicons
                      name="information-circle-outline"
                      size={18}
                      color={accentColor}
                    />
                    <Text style={styles.tipText}>
                      Al vincular este correo, su cuenta quedará configurada con
                      el rol administrativo de secretaria asociado a tu
                      consultorio.
                    </Text>
                  </View>
                ) : null}

                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    { backgroundColor: accentColor },
                    guardando && { opacity: 0.65 },
                  ]}
                  onPress={guardarMiembro}
                  disabled={guardando}
                >
                  {guardando ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitBtnText}>
                      {editandoItem ? "Guardar Cambios" : "Vincular al Equipo"}
                    </Text>
                  )}
                </TouchableOpacity>

                {!editandoItem ? (
                  <TouchableOpacity
                    style={styles.inviteLinkBtn}
                    onPress={() => compartirInvitacion()}
                  >
                    <Ionicons
                      name="share-outline"
                      size={16}
                      color={accentColor}
                    />
                    <Text
                      style={[styles.inviteLinkText, { color: accentColor }]}
                    >
                      Compartir invitación por WhatsApp
                    </Text>
                  </TouchableOpacity>
                ) : null}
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
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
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
  addHeaderBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  addHeaderText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  listContainer: { padding: 20, paddingBottom: 40 },
  permissionsCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 16,
    gap: 8,
  },
  permHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 2,
  },
  permTitle: { fontSize: 14, fontWeight: "900", color: "#0f172a" },
  permRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  permText: { flex: 1, fontSize: 12.5, color: "#475569", lineHeight: 18 },
  permBold: { fontWeight: "800", color: "#0f172a" },
  memberCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 12,
  },
  memberTop: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  avatarLetter: { fontSize: 20, fontWeight: "900" },
  memberName: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  memberEmail: { fontSize: 13, color: "#475569", marginTop: 2 },
  memberDate: { fontSize: 11, color: "#94a3b8", marginTop: 2 },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  memberActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  deleteActionBtn: {
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
    marginLeft: "auto",
  },
  actionBtnText: { fontSize: 12, fontWeight: "800" },
  actionBtnTextDark: { fontSize: 12, fontWeight: "800", color: "#334155" },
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
    maxHeight: "82%",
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
  tipBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  tipText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#0f172a",
    lineHeight: 18,
  },
  submitBtn: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: "center",
    marginBottom: 10,
  },
  submitBtnText: { color: "#ffffff", fontSize: 15, fontWeight: "900" },
  inviteLinkBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    marginBottom: 10,
  },
  inviteLinkText: { fontSize: 13, fontWeight: "800" },
});
