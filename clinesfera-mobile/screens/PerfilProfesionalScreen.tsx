import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Share,
  Linking,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import * as WebBrowser from "expo-web-browser";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";
type ModalidadAtencion = "Online" | "Presencial" | "Ambas";

interface PerfilProfesionalScreenProps {
  route: {
    params?: {
      session?: Session | null;
      userRole?: RolUsuario | null;
    };
  };
  navigation: {
    goBack: () => void;
    navigate: (screen: string, params?: Record<string, unknown>) => void;
  };
}

const WEB_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || "https://saas-clinico-2ge6.vercel.app"
).replace(/\/$/, "");

const COLORES_MARCA = [
  "#4f46e5",
  "#0d9488",
  "#0284c7",
  "#7c3aed",
  "#059669",
  "#db2777",
  "#d97706",
  "#0f172a",
];

const MODALIDADES: ModalidadAtencion[] = ["Online", "Presencial", "Ambas"];

function obtenerBadgeVerificacion(estado?: string | null): {
  bg: string;
  text: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
} {
  const normalizado = (estado || "pendiente").toLowerCase();
  if (normalizado === "aprobado") {
    return {
      bg: "#dcfce7",
      text: "#166534",
      label: "Verificado",
      icon: "checkmark-circle",
    };
  }
  if (normalizado === "rechazado") {
    return {
      bg: "#fee2e2",
      text: "#991b1b",
      label: "Rechazado",
      icon: "alert-circle",
    };
  }
  return {
    bg: "#fef3c7",
    text: "#92400e",
    label: "Pendiente",
    icon: "time-outline",
  };
}

export default function PerfilProfesionalScreen({
  route,
  navigation,
}: PerfilProfesionalScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const isMedico = userRole === "medico";
  const tablaPerfil = isMedico ? "perfil_medico" : "perfil_psicologo";
  const roleColumn: "medico_id" | "psicologo_id" = isMedico
    ? "medico_id"
    : "psicologo_id";
  const defaultAccent = isMedico ? "#0d9488" : "#4f46e5";

  const isFocused = useIsFocused();

  const [userId, setUserId] = useState<string | null>(
    sessionParam?.user?.id ?? null,
  );
  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [subiendoDoc, setSubiendoDoc] = useState(false);
  const [sincronizandoCal, setSincronizandoCal] = useState(false);
  const [enlaceCopiado, setEnlaceCopiado] = useState(false);

  // Estado de verificación y documento
  const [estadoVerificacion, setEstadoVerificacion] = useState("pendiente");
  const [urlDocumento, setUrlDocumento] = useState<string | null>(null);

  // Integración Google Calendar
  const [calendarConectado, setCalendarConectado] = useState(false);

  // Campos compartidos
  const [nombres, setNombres] = useState("");
  const [apellidos, setApellidos] = useState("");
  const [especialidad, setEspecialidad] = useState("");
  const [ciudad, setCiudad] = useState("");
  const [telefono, setTelefono] = useState("");
  const [nombreComercial, setNombreComercial] = useState("");
  const [eslogan, setEslogan] = useState("");
  const [colorMarca, setColorMarca] = useState(defaultAccent);
  const [precioConsulta, setPrecioConsulta] = useState("");
  const [modalidad, setModalidad] = useState<ModalidadAtencion>("Ambas");
  const [bio, setBio] = useState("");
  const [videoUrl, setVideoUrl] = useState("");

  // Campos exclusivos por rol
  const [registroSenescyt, setRegistroSenescyt] = useState("");
  const [codigoMsp, setCodigoMsp] = useState("");
  const [cedula, setCedula] = useState("");
  const [experienciaAnos, setExperienciaAnos] = useState("");
  const [mision, setMision] = useState("");

  const accentColor = colorMarca || defaultAccent;
  const enlacePublico = userId ? `${WEB_BASE_URL}/p/${userId}` : "";

  const cargarPerfil = useCallback(async () => {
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

      const uid = currentSession.user.id;
      setUserId(uid);

      const [resPerfil, resOauth] = await Promise.all([
        supabase
          .from(tablaPerfil)
          .select("*")
          .eq(roleColumn, uid)
          .maybeSingle(),
        supabase
          .from("integraciones_oauth")
          .select("estado")
          .eq(roleColumn, uid)
          .eq("proveedor", "google_calendar")
          .maybeSingle(),
      ]);

      if (resPerfil.data) {
        const d = resPerfil.data as Record<string, unknown>;
        setNombres(String(d.nombres || ""));
        setApellidos(String(d.apellidos || ""));
        setEspecialidad(String(d.especialidad || ""));
        setCiudad(String(d.ciudad || ""));
        setTelefono(String(d.telefono || ""));
        setNombreComercial(String(d.nombre_comercial || ""));
        setEslogan(String(d.eslogan || ""));
        setColorMarca(String(d.color_marca || defaultAccent));
        setPrecioConsulta(
          d.precio_consulta !== null && d.precio_consulta !== undefined
            ? String(d.precio_consulta)
            : "",
        );
        const modRaw = String(d.modalidad || "Ambas");
        setModalidad(
          modRaw === "Online" || modRaw === "Presencial" ? modRaw : "Ambas",
        );
        setBio(String(d.bio || ""));
        setVideoUrl(String(d.video_presentacion_url || ""));
        setEstadoVerificacion(String(d.estado_verificacion || "pendiente"));
        setUrlDocumento(d.url_documento ? String(d.url_documento) : null);

        if (isMedico) {
          setRegistroSenescyt(String(d.registro_senescyt || ""));
          setCodigoMsp(String(d.codigo_msp || ""));
        } else {
          setCedula(String(d.cedula || ""));
          setExperienciaAnos(
            d.experiencia_anos !== null && d.experiencia_anos !== undefined
              ? String(d.experiencia_anos)
              : "",
          );
          setMision(String(d.mision || ""));
        }
      }

      setCalendarConectado(
        (resOauth.data?.estado || "").toLowerCase() === "conectado",
      );
    } catch (error) {
      console.error("Error cargando perfil profesional:", error);
    } finally {
      setCargando(false);
      setRefreshing(false);
    }
  }, [sessionParam, tablaPerfil, roleColumn, defaultAccent, isMedico]);

  useEffect(() => {
    if (isFocused) {
      cargarPerfil();
    }
  }, [isFocused, cargarPerfil]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarPerfil();
  };

  const guardarPerfil = async () => {
    if (!userId) {
      Alert.alert("Sesión no disponible", "Vuelve a iniciar sesión.");
      return;
    }

    if (!nombres.trim()) {
      Alert.alert("Campo requerido", "Ingresa al menos tus nombres.");
      return;
    }

    const precioLimpio = precioConsulta.trim().replace(",", ".");
    const precioNumerico = precioLimpio ? parseFloat(precioLimpio) : null;
    if (
      precioLimpio &&
      (Number.isNaN(precioNumerico) || (precioNumerico ?? 0) < 0)
    ) {
      Alert.alert(
        "Tarifa inválida",
        "Ingresa un precio numérico válido (ej. 35 o 40.00).",
      );
      return;
    }

    setGuardando(true);
    try {
      const camposComunes = {
        [roleColumn]: userId,
        nombres: nombres.trim(),
        apellidos: apellidos.trim(),
        especialidad:
          especialidad.trim() ||
          (isMedico ? "Medicina General" : "Psicología Clínica"),
        ciudad: ciudad.trim() || null,
        telefono: telefono.trim() || null,
        nombre_comercial: nombreComercial.trim() || null,
        eslogan: eslogan.trim() || null,
        color_marca: colorMarca.trim() || defaultAccent,
        precio_consulta: precioNumerico,
        modalidad,
        bio: bio.trim() || null,
        video_presentacion_url: videoUrl.trim() || null,
      };

      const payload = isMedico
        ? {
            ...camposComunes,
            registro_senescyt: registroSenescyt.trim() || null,
            codigo_msp: codigoMsp.trim() || null,
            updated_at: new Date().toISOString(),
          }
        : {
            ...camposComunes,
            cedula: cedula.trim() || null,
            experiencia_anos: experienciaAnos.trim()
              ? parseInt(experienciaAnos.trim(), 10) || null
              : null,
            mision: mision.trim() || null,
            actualizado_en: new Date().toISOString(),
          };

      const { error } = isMedico
        ? await supabase.from("perfil_medico").upsert(
            {
              ...camposComunes,
              registro_senescyt: registroSenescyt.trim() || null,
              codigo_msp: codigoMsp.trim() || null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "medico_id" },
          )
        : await supabase.from("perfil_psicologo").upsert(
            {
              ...camposComunes,
              cedula: cedula.trim() || null,
              experiencia_anos: experienciaAnos.trim()
                ? parseInt(experienciaAnos.trim(), 10) || null
                : null,
              mision: mision.trim() || null,
              actualizado_en: new Date().toISOString(),
            },
            { onConflict: "psicologo_id" },
          );

      if (error) throw error;

      Alert.alert(
        "Perfil guardado",
        "Tus datos profesionales y tu escaparate público se actualizaron.",
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo guardar tu perfil.";
      Alert.alert("Error al guardar", msg);
    } finally {
      setGuardando(false);
    }
  };

  const subirDocumentoVerificacion = async () => {
    if (!userId) return;

    try {
      const resultado = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*"],
        copyToCacheDirectory: true,
      });

      if (resultado.canceled || !resultado.assets?.[0]) return;

      const archivo = resultado.assets[0];
      if (archivo.size && archivo.size > 10 * 1024 * 1024) {
        Alert.alert(
          "Archivo muy grande",
          "El documento debe pesar menos de 10 MB.",
        );
        return;
      }

      setSubiendoDoc(true);

      const response = await fetch(archivo.uri);
      const arrayBuffer = await response.arrayBuffer();

      const extension =
        archivo.name?.split(".").pop()?.toLowerCase() ||
        (archivo.mimeType?.includes("pdf") ? "pdf" : "jpg");
      const filePath = `${userId}-${Date.now()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("documentos_verificacion")
        .upload(filePath, arrayBuffer, {
          contentType: archivo.mimeType || "application/pdf",
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { data: pub } = supabase.storage
        .from("documentos_verificacion")
        .getPublicUrl(filePath);

      const nuevaUrl = pub.publicUrl;

      const { error: dbError } = await supabase.from(tablaPerfil).upsert(
        {
          [roleColumn]: userId,
          url_documento: nuevaUrl,
          ...(isMedico
            ? { updated_at: new Date().toISOString() }
            : { actualizado_en: new Date().toISOString() }),
        },
        { onConflict: roleColumn },
      );

      if (dbError) throw dbError;

      setUrlDocumento(nuevaUrl);
      Alert.alert(
        "Documento cargado",
        "Tu título o credencial quedó adjunto para validación.",
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo subir el documento.";
      Alert.alert("Error al subir", msg);
    } finally {
      setSubiendoDoc(false);
    }
  };

  const copiarEnlacePublico = async () => {
    if (!enlacePublico) return;
    await Clipboard.setStringAsync(enlacePublico);
    setEnlaceCopiado(true);
    setTimeout(() => setEnlaceCopiado(false), 2000);
  };

  const compartirEnlacePublico = async () => {
    if (!enlacePublico) return;
    try {
      await Share.share({
        message: `Agenda tu consulta conmigo en Clinesfera: ${enlacePublico}`,
        url: enlacePublico,
      });
    } catch {
      // Cancelado por usuario
    }
  };

  const conectarGoogleCalendar = async () => {
    if (!userId) return;
    try {
      const url = `${WEB_BASE_URL}/api/calendario/conectar?usuario_id=${encodeURIComponent(userId)}&rol=${encodeURIComponent(userRole)}`;
      await WebBrowser.openBrowserAsync(url);
      cargarPerfil();
    } catch {
      Alert.alert(
        "Error",
        "No se pudo abrir la ventana de conexión con Google Calendar.",
      );
    }
  };

  const sincronizarGoogleCalendar = async () => {
    if (!userId) return;
    setSincronizandoCal(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const res = await fetch(`${WEB_BASE_URL}/api/calendario/sync`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify({
          [roleColumn]: userId,
          usuario_id: userId,
          rol: userRole,
        }),
      });

      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        throw new Error(
          data.error || "No se pudo sincronizar Google Calendar.",
        );
      }

      Alert.alert(
        "Calendario sincronizado",
        data.message || "Tus citas fueron sincronizadas con Google Calendar.",
      );
    } catch (err: unknown) {
      Alert.alert(
        "Error de sincronización",
        err instanceof Error
          ? err.message
          : "Intenta reconectar tu cuenta de Google Calendar.",
      );
    } finally {
      setSincronizandoCal(false);
    }
  };

  const badge = obtenerBadgeVerificacion(estadoVerificacion);

  if (cargando) {
    return (
      <SafeAreaView style={styles.centerBox}>
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color={defaultAccent} />
      </SafeAreaView>
    );
  }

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
            <Text style={styles.headerTitle}>Mi Perfil Profesional</Text>
            <Text style={styles.headerSub}>
              {isMedico ? "Portal Médico" : "Portal Psicología"}
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.saveHeaderBtn,
              { backgroundColor: accentColor },
              guardando && { opacity: 0.65 },
            ]}
            onPress={guardarPerfil}
            disabled={guardando}
          >
            {guardando ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text style={styles.saveHeaderText}>Guardar</Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={accentColor}
            />
          }
        >
          {/* TARJETA DE ESCAPARATE PÚBLICO Y VERIFICACIÓN */}
          <View style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <View
                style={[styles.avatarBadge, { backgroundColor: accentColor }]}
              >
                <Text style={styles.avatarLetter}>
                  {(nombreComercial || nombres || "P").charAt(0).toUpperCase()}
                </Text>
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.heroName} numberOfLines={1}>
                  {nombreComercial.trim() ||
                    `${nombres} ${apellidos}`.trim() ||
                    "Completa tu perfil"}
                </Text>
                <Text style={styles.heroSpec} numberOfLines={1}>
                  {especialidad.trim() ||
                    (isMedico ? "Medicina General" : "Psicología Clínica")}
                </Text>
              </View>

              <View style={[styles.statusPill, { backgroundColor: badge.bg }]}>
                <Ionicons name={badge.icon} size={13} color={badge.text} />
                <Text style={[styles.statusPillText, { color: badge.text }]}>
                  {badge.label}
                </Text>
              </View>
            </View>

            {userId ? (
              <View style={styles.publicActionsRow}>
                <TouchableOpacity
                  style={styles.publicActionBtn}
                  onPress={copiarEnlacePublico}
                >
                  <Ionicons
                    name={enlaceCopiado ? "checkmark" : "copy-outline"}
                    size={16}
                    color={accentColor}
                  />
                  <Text
                    style={[styles.publicActionText, { color: accentColor }]}
                  >
                    {enlaceCopiado ? "Copiado" : "Copiar link"}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.publicActionBtn}
                  onPress={() =>
                    navigation.navigate("PerfilPublico", {
                      profesionalId: userId,
                    })
                  }
                >
                  <Ionicons name="eye-outline" size={16} color="#0f172a" />
                  <Text style={styles.publicActionTextDark}>Vista previa</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.publicActionBtn}
                  onPress={compartirEnlacePublico}
                >
                  <Ionicons
                    name="share-social-outline"
                    size={16}
                    color="#0f172a"
                  />
                  <Text style={styles.publicActionTextDark}>Compartir</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          {/* SECCIÓN 1: IDENTIDAD Y CREDENCIALES */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Identidad y Credenciales</Text>

            <View style={styles.rowInputs}>
              <View style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}>
                <Text style={styles.label}>Nombres *</Text>
                <TextInput
                  style={styles.input}
                  value={nombres}
                  onChangeText={setNombres}
                  placeholder="Ej. Esteban"
                  placeholderTextColor="#94a3b8"
                />
              </View>
              <View style={[styles.inputGroup, { flex: 1, marginLeft: 8 }]}>
                <Text style={styles.label}>Apellidos</Text>
                <TextInput
                  style={styles.input}
                  value={apellidos}
                  onChangeText={setApellidos}
                  placeholder="Ej. Pineda"
                  placeholderTextColor="#94a3b8"
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Especialidad</Text>
              <TextInput
                style={styles.input}
                value={especialidad}
                onChangeText={setEspecialidad}
                placeholder={
                  isMedico
                    ? "Ej. Medicina General, Pediatría"
                    : "Ej. Psicología Clínica, Terapia Cognitivo Conductual"
                }
                placeholderTextColor="#94a3b8"
              />
            </View>

            <View style={styles.rowInputs}>
              <View style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}>
                <Text style={styles.label}>Ciudad</Text>
                <TextInput
                  style={styles.input}
                  value={ciudad}
                  onChangeText={setCiudad}
                  placeholder="Ej. Quito, Ibarra"
                  placeholderTextColor="#94a3b8"
                />
              </View>
              <View style={[styles.inputGroup, { flex: 1, marginLeft: 8 }]}>
                <Text style={styles.label}>Teléfono / WhatsApp</Text>
                <TextInput
                  style={styles.input}
                  value={telefono}
                  onChangeText={setTelefono}
                  keyboardType="phone-pad"
                  placeholder="0991234567"
                  placeholderTextColor="#94a3b8"
                />
              </View>
            </View>

            {isMedico ? (
              <View style={styles.rowInputs}>
                <View style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}>
                  <Text style={styles.label}>Reg. SENESCYT</Text>
                  <TextInput
                    style={styles.input}
                    value={registroSenescyt}
                    onChangeText={setRegistroSenescyt}
                    placeholder="Ej. 1005-2021-..."
                    placeholderTextColor="#94a3b8"
                  />
                </View>
                <View style={[styles.inputGroup, { flex: 1, marginLeft: 8 }]}>
                  <Text style={styles.label}>Código MSP</Text>
                  <TextInput
                    style={styles.input}
                    value={codigoMsp}
                    onChangeText={setCodigoMsp}
                    placeholder="Ej. MSP-12345"
                    placeholderTextColor="#94a3b8"
                  />
                </View>
              </View>
            ) : (
              <View style={styles.rowInputs}>
                <View style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}>
                  <Text style={styles.label}>Cédula</Text>
                  <TextInput
                    style={styles.input}
                    value={cedula}
                    onChangeText={setCedula}
                    keyboardType="numeric"
                    placeholder="1002345678"
                    placeholderTextColor="#94a3b8"
                  />
                </View>
                <View style={[styles.inputGroup, { flex: 1, marginLeft: 8 }]}>
                  <Text style={styles.label}>Años Experiencia</Text>
                  <TextInput
                    style={styles.input}
                    value={experienciaAnos}
                    onChangeText={setExperienciaAnos}
                    keyboardType="numeric"
                    placeholder="Ej. 5"
                    placeholderTextColor="#94a3b8"
                  />
                </View>
              </View>
            )}

            {/* DOCUMENTO DE VERIFICACIÓN */}
            <View style={styles.docBox}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.docTitle}>
                  Documento de Verificación (Título / Licencia)
                </Text>
                <Text style={styles.docSub}>
                  {urlDocumento
                    ? "Documento adjunto en el sistema."
                    : "Sube tu título en PDF o imagen para ser verificado."}
                </Text>
              </View>

              <View style={styles.docBtns}>
                {urlDocumento ? (
                  <TouchableOpacity
                    style={styles.docViewBtn}
                    onPress={() =>
                      Linking.openURL(urlDocumento).catch(() =>
                        Alert.alert("Error", "No se pudo abrir el documento."),
                      )
                    }
                  >
                    <Ionicons
                      name="document-text-outline"
                      size={18}
                      color={accentColor}
                    />
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  style={[
                    styles.docUploadBtn,
                    { backgroundColor: accentColor },
                    subiendoDoc && { opacity: 0.6 },
                  ]}
                  onPress={subirDocumentoVerificacion}
                  disabled={subiendoDoc}
                >
                  {subiendoDoc ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <>
                      <Ionicons
                        name="cloud-upload-outline"
                        size={16}
                        color="#ffffff"
                      />
                      <Text style={styles.docUploadText}>
                        {urlDocumento ? "Cambiar" : "Subir"}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* SECCIÓN 2: ESCAPARATE MARKETPLACE Y MARCA */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Escaparate Público y Marca</Text>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Nombre Comercial / Consultorio</Text>
              <TextInput
                style={styles.input}
                value={nombreComercial}
                onChangeText={setNombreComercial}
                placeholder="Ej. Consultorio Integral Clinesfera"
                placeholderTextColor="#94a3b8"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Eslogan</Text>
              <TextInput
                style={styles.input}
                value={eslogan}
                onChangeText={setEslogan}
                placeholder="Ej. Acompañamiento clínico basado en evidencia"
                placeholderTextColor="#94a3b8"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Precio de Consulta (USD)</Text>
              <TextInput
                style={styles.input}
                value={precioConsulta}
                onChangeText={setPrecioConsulta}
                keyboardType="decimal-pad"
                placeholder="Ej. 35.00"
                placeholderTextColor="#94a3b8"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Modalidad de Atención</Text>
              <View style={styles.modalidadRow}>
                {MODALIDADES.map((mod) => {
                  const activo = modalidad === mod;
                  return (
                    <TouchableOpacity
                      key={mod}
                      style={[
                        styles.modChip,
                        activo && {
                          backgroundColor: accentColor,
                          borderColor: accentColor,
                        },
                      ]}
                      onPress={() => setModalidad(mod)}
                    >
                      <Text
                        style={[
                          styles.modChipText,
                          activo && { color: "#ffffff" },
                        ]}
                      >
                        {mod}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Color de Marca</Text>
              <View style={styles.colorsRow}>
                {COLORES_MARCA.map((hex) => {
                  const activo = colorMarca.toLowerCase() === hex.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={hex}
                      style={[
                        styles.colorCircle,
                        { backgroundColor: hex },
                        activo && styles.colorCircleActive,
                      ]}
                      onPress={() => setColorMarca(hex)}
                    >
                      {activo ? (
                        <Ionicons name="checkmark" size={16} color="#ffffff" />
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Biografía Profesional</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={bio}
                onChangeText={setBio}
                multiline
                textAlignVertical="top"
                placeholder="Cuéntale a tus pacientes tu formación, enfoque y experiencia..."
                placeholderTextColor="#94a3b8"
              />
            </View>

            {!isMedico ? (
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Misión Terapéutica</Text>
                <TextInput
                  style={[styles.input, styles.textAreaSmall]}
                  value={mision}
                  onChangeText={setMision}
                  multiline
                  textAlignVertical="top"
                  placeholder="Propósito y valores de tu práctica clínica..."
                  placeholderTextColor="#94a3b8"
                />
              </View>
            ) : null}

            <View style={[styles.inputGroup, { marginBottom: 0 }]}>
              <Text style={styles.label}>
                Video de Presentación (YouTube o Vimeo)
              </Text>
              <TextInput
                style={styles.input}
                value={videoUrl}
                onChangeText={setVideoUrl}
                autoCapitalize="none"
                keyboardType="url"
                placeholder="https://www.youtube.com/watch?v=..."
                placeholderTextColor="#94a3b8"
              />
            </View>
          </View>

          {/* SECCIÓN 3: INTEGRACIÓN GOOGLE CALENDAR */}
          <View style={styles.sectionCard}>
            <View style={styles.calHeader}>
              <View style={styles.calTitleRow}>
                <Ionicons
                  name="calendar-outline"
                  size={22}
                  color={accentColor}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitleCompact}>
                    Google Calendar
                  </Text>
                  <Text style={styles.calSub}>
                    Sincroniza tus citas y enlaces de Google Meet.
                  </Text>
                </View>
              </View>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: calendarConectado ? "#dcfce7" : "#f1f5f9",
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusPillText,
                    { color: calendarConectado ? "#166534" : "#64748b" },
                  ]}
                >
                  {calendarConectado ? "Conectado" : "Sin conectar"}
                </Text>
              </View>
            </View>

            <View style={styles.calActionsRow}>
              <TouchableOpacity
                style={[styles.calBtnOutline, { borderColor: accentColor }]}
                onPress={conectarGoogleCalendar}
              >
                <Ionicons name="open-outline" size={16} color={accentColor} />
                <Text
                  style={[styles.calBtnOutlineText, { color: accentColor }]}
                >
                  {calendarConectado ? "Reconectar" : "Conectar Google"}
                </Text>
              </TouchableOpacity>

              {calendarConectado ? (
                <TouchableOpacity
                  style={[
                    styles.calBtnSolid,
                    { backgroundColor: accentColor },
                    sincronizandoCal && { opacity: 0.65 },
                  ]}
                  onPress={sincronizarGoogleCalendar}
                  disabled={sincronizandoCal}
                >
                  {sincronizandoCal ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <>
                      <Ionicons name="sync-outline" size={16} color="#ffffff" />
                      <Text style={styles.calBtnSolidText}>Sincronizar</Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          {/* BOTÓN FINAL DE GUARDAR */}
          <TouchableOpacity
            style={[
              styles.bottomSaveBtn,
              { backgroundColor: accentColor },
              guardando && { opacity: 0.65 },
            ]}
            onPress={guardarPerfil}
            disabled={guardando}
            activeOpacity={0.85}
          >
            {guardando ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <>
                <Ionicons name="save-outline" size={20} color="#ffffff" />
                <Text style={styles.bottomSaveText}>
                  Guardar Perfil Profesional
                </Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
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
    backgroundColor: "#f8fafc",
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
  saveHeaderBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    minWidth: 74,
    alignItems: "center",
  },
  saveHeaderText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  scrollContent: { padding: 20, paddingBottom: 50, gap: 16 },
  heroCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatarBadge: {
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarLetter: { color: "#ffffff", fontSize: 22, fontWeight: "900" },
  heroName: { fontSize: 17, fontWeight: "900", color: "#0f172a" },
  heroSpec: { fontSize: 12, fontWeight: "700", color: "#64748b", marginTop: 2 },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  publicActionsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  publicActionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  publicActionText: { fontSize: 12, fontWeight: "800" },
  publicActionTextDark: { fontSize: 12, fontWeight: "800", color: "#0f172a" },
  sectionCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 16,
  },
  sectionTitleCompact: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
  },
  rowInputs: { flexDirection: "row" },
  inputGroup: { marginBottom: 14 },
  label: {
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
  },
  textArea: { minHeight: 100 },
  textAreaSmall: { minHeight: 76 },
  docBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginTop: 4,
  },
  docTitle: { fontSize: 13, fontWeight: "800", color: "#0f172a" },
  docSub: { fontSize: 11, color: "#64748b", marginTop: 2 },
  docBtns: { flexDirection: "row", alignItems: "center", gap: 6 },
  docViewBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    justifyContent: "center",
    alignItems: "center",
  },
  docUploadBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  docUploadText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  modalidadRow: { flexDirection: "row", gap: 8 },
  modChip: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
    alignItems: "center",
  },
  modChipText: { fontSize: 13, fontWeight: "700", color: "#64748b" },
  colorsRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  colorCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: "center",
    alignItems: "center",
  },
  colorCircleActive: {
    borderWidth: 3,
    borderColor: "#cbd5e1",
  },
  calHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 14,
  },
  calTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  calSub: { fontSize: 12, color: "#64748b", marginTop: 2 },
  calActionsRow: { flexDirection: "row", gap: 10 },
  calBtnOutline: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    backgroundColor: "#ffffff",
  },
  calBtnOutlineText: { fontSize: 13, fontWeight: "800" },
  calBtnSolid: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
  },
  calBtnSolidText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  bottomSaveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
    borderRadius: 16,
  },
  bottomSaveText: { color: "#ffffff", fontSize: 16, fontWeight: "900" },
});
