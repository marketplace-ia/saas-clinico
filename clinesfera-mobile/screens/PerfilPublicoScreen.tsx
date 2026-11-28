import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as Clipboard from "expo-clipboard";
import { WebView } from "react-native-webview";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";

interface PerfilPublico {
  id_profesional: string;
  nombres?: string;
  apellidos?: string;
  nombre_comercial?: string;
  especialidad: string;
  ciudad?: string;
  eslogan?: string;
  color_marca: string;
  precio_consulta: number;
  modalidad: string;
  bio?: string;
  video_presentacion_url?: string;
  rol: "medico" | "psicologo";
}

interface DatosBancarios {
  banco: string;
  tipo_cuenta: string;
  numero_cuenta: string;
  titular: string;
  identificacion: string;
}

interface CampoHistoriaDinamica {
  id: string;
  tipo: "texto_corto" | "parrafo" | "seleccion" | "casilla";
  etiqueta: string;
  requerido: boolean;
  opciones?: string[];
}

interface ArchivoComprobante {
  uri: string;
  name: string;
  mimeType: string;
  size?: number;
}

interface PerfilPublicoScreenProps {
  route: {
    params?: {
      profesionalId?: string;
    };
  };
  navigation: {
    goBack: () => void;
  };
}

const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || "https://saas-clinico-2ge6.vercel.app"
).replace(/\/$/, "");

const CONSENTIMIENTO_PREDETERMINADO = `CONSENTIMIENTO INFORMADO PARA ATENCIÓN PSICOLÓGICA

Yo, [NOMBRE_PACIENTE], con fecha [FECHA_ACTUAL], declaro de manera libre y voluntaria que he sido informado/a sobre la naturaleza, objetivos y alcance de las sesiones psicológicas con [NOMBRE_PROFESIONAL].

1. CONFIDENCIALIDAD: Toda la información compartida en consulta es estrictamente confidencial y protegida bajo secreto profesional, salvo en los casos previstos por la ley cuando exista riesgo inminente para mi integridad o la de terceros.
2. MODALIDAD Y DURACIÓN: Comprendo que las sesiones pueden realizarse de forma presencial o mediante teleconsulta en un espacio privado.
3. CANCELACIONES Y REPROGRAMACIÓN: Me comprometo a notificar cualquier cambio o cancelación con anticipación razonable.
4. VOLUNTARIEDAD: Entiendo que puedo realizar preguntas en cualquier momento y dar por terminado el proceso terapéutico cuando lo considere oportuno.

Al firmar este documento confirmo haber leído y aceptado los términos descritos.`;

const SIGNATURE_PAD_HTML = `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #ffffff; touch-action: none; }
    canvas { width: 100%; height: 100%; display: block; touch-action: none; }
  </style>
</head>
<body>
  <canvas id="pad"></canvas>
  <script>
    const canvas = document.getElementById('pad');
    const ctx = canvas.getContext('2d');
    let drawing = false;
    let hasStroke = false;

    function resize() {
      const ratio = window.devicePixelRatio || 1;
      canvas.width = window.innerWidth * ratio;
      canvas.height = window.innerHeight * ratio;
      ctx.scale(ratio, ratio);
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0f172a';
    }
    resize();

    function getPos(e) {
      const rect = canvas.getBoundingClientRect();
      const t = e.touches ? e.touches[0] : e;
      return { x: t.clientX - rect.left, y: t.clientY - rect.top };
    }

    function start(e) {
      e.preventDefault();
      drawing = true;
      hasStroke = true;
      const pos = getPos(e);
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
    }

    function move(e) {
      if (!drawing) return;
      e.preventDefault();
      const pos = getPos(e);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    }

    function end(e) {
      if (!drawing) return;
      e.preventDefault();
      drawing = false;
      if (hasStroke && window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(canvas.toDataURL('image/png'));
      }
    }

    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end, { passive: false });
    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    canvas.addEventListener('mouseup', end);
  </script>
</body>
</html>
`;

function formatDateLocal(date: Date): string {
  const anio = date.getFullYear();
  const mes = String(date.getMonth() + 1).padStart(2, "0");
  const dia = String(date.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function formatTimeHHMM(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function getEmbedVideoUrl(url?: string): string | null {
  if (!url) return null;
  const limpia = url.trim();
  if (limpia.includes("youtube.com/watch?v=")) {
    const videoId = limpia.split("watch?v=")[1]?.split("&")[0];
    return videoId ? `https://www.youtube.com/embed/${videoId}` : null;
  }
  if (limpia.includes("youtu.be/")) {
    const videoId = limpia.split("youtu.be/")[1]?.split("?")[0];
    return videoId ? `https://www.youtube.com/embed/${videoId}` : null;
  }
  if (limpia.includes("vimeo.com/") && !limpia.includes("player.vimeo.com")) {
    const videoId = limpia.split("vimeo.com/")[1]?.split("?")[0];
    return videoId ? `https://player.vimeo.com/video/${videoId}` : null;
  }
  return limpia;
}

export default function PerfilPublicoScreen({
  route,
  navigation,
}: PerfilPublicoScreenProps) {
  const profesionalId = route.params?.profesionalId || "";

  const [cargando, setCargando] = useState(true);
  const [perfil, setPerfil] = useState<PerfilPublico | null>(null);
  const [banco, setBanco] = useState<DatosBancarios | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [cuentaCopiada, setCuentaCopiada] = useState(false);

  // Modal de reserva + onboarding (1: Datos, 2: Pago, 3: CI, 4: Historia, 5: Éxito)
  const [modalAbierto, setModalAbierto] = useState(false);
  const [pasoReserva, setPasoReserva] = useState(1);
  const [procesando, setProcesando] = useState(false);
  const [errorReserva, setErrorReserva] = useState("");

  // Datos del paciente
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [telefono, setTelefono] = useState("");
  const [modalidadCita, setModalidadCita] = useState<"Online" | "Presencial">(
    "Online",
  );
  const [fechaCita, setFechaCita] = useState<Date>(() => new Date());
  const [horaCita, setHoraCita] = useState<Date>(() => {
    const d = new Date();
    d.setHours(10, 0, 0, 0);
    return d;
  });
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);

  const [archivo, setArchivo] = useState<ArchivoComprobante | null>(null);
  const [citaIdGenerada, setCitaIdGenerada] = useState<string | null>(null);
  const [pacienteIdGenerado, setPacienteIdGenerado] = useState<string | null>(
    null,
  );

  // Onboarding: Consentimiento
  const [tieneConsentimiento, setTieneConsentimiento] = useState(false);
  const [plantillaConsentimientoId, setPlantillaConsentimientoId] = useState<
    string | null
  >(null);
  const [textoConsentimiento, setTextoConsentimiento] = useState("");
  const [firmaBase64, setFirmaBase64] = useState("");
  const [signatureKey, setSignatureKey] = useState(0);
  const [firmaFisica, setFirmaFisica] = useState(false);

  // Onboarding: Historia Dinámica
  const [tieneHistoria, setTieneHistoria] = useState(false);
  const [plantillaHistoria, setPlantillaHistoria] = useState<{
    id: string;
    titulo: string;
    campos: CampoHistoriaDinamica[];
  } | null>(null);
  const [respuestasHistoria, setRespuestasHistoria] = useState<
    Record<string, string | boolean | string[]>
  >({});

  useEffect(() => {
    const cargarTodo = async () => {
      if (!profesionalId) {
        setErrorCarga("Especialista no especificado.");
        setCargando(false);
        return;
      }

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.user?.email) {
          setEmail(session.user.email);
          const { data: rolRow } = await supabase
            .from("roles_usuarios")
            .select("nombre, telefono")
            .eq("correo", session.user.email)
            .maybeSingle();
          if (rolRow?.nombre) setNombre(rolRow.nombre);
          if (rolRow?.telefono) setTelefono(rolRow.telefono);
        }

        let datosEncontrados = null;
        let rolDetectado: "medico" | "psicologo" = "psicologo";

        const { data: dataPsi } = await supabase
          .from("perfil_psicologo")
          .select("*")
          .eq("psicologo_id", profesionalId)
          .maybeSingle();

        if (dataPsi) {
          datosEncontrados = dataPsi;
        } else {
          const { data: dataMed } = await supabase
            .from("perfil_medico")
            .select("*")
            .eq("medico_id", profesionalId)
            .maybeSingle();

          if (dataMed) {
            datosEncontrados = dataMed;
            rolDetectado = "medico";
          }
        }

        if (!datosEncontrados) {
          throw new Error("Perfil profesional no encontrado.");
        }

        const modalidadPerfil = datosEncontrados.modalidad || "Ambas";
        setModalidadCita(
          modalidadPerfil === "Presencial" ? "Presencial" : "Online",
        );

        setPerfil({
          id_profesional: profesionalId,
          rol: rolDetectado,
          nombres: datosEncontrados.nombres || undefined,
          apellidos: datosEncontrados.apellidos || undefined,
          nombre_comercial: datosEncontrados.nombre_comercial || undefined,
          especialidad:
            datosEncontrados.especialidad ||
            (rolDetectado === "medico" ? "Medicina General" : "Psicología"),
          ciudad: datosEncontrados.ciudad || undefined,
          eslogan: datosEncontrados.eslogan || undefined,
          color_marca:
            datosEncontrados.color_marca ||
            (rolDetectado === "medico" ? "#0d9488" : "#4f46e5"),
          precio_consulta: Number(datosEncontrados.precio_consulta) || 0,
          modalidad: modalidadPerfil,
          bio: datosEncontrados.bio || undefined,
          video_presentacion_url:
            datosEncontrados.video_presentacion_url || undefined,
        });

        // Datos bancarios
        if (rolDetectado === "medico") {
          const { data: dataBancoMed } = await supabase
            .from("configuracion_bancaria_medico")
            .select("*")
            .eq("medico_id", profesionalId)
            .maybeSingle();
          if (dataBancoMed?.numero_cuenta) {
            setBanco(dataBancoMed as DatosBancarios);
          }
        } else {
          const { data: dataBancoPsi } = await supabase
            .from("configuracion_bancaria_psicologo")
            .select("*")
            .eq("psicologo_id", profesionalId)
            .maybeSingle();

          if (dataBancoPsi?.numero_cuenta) {
            setBanco(dataBancoPsi as DatosBancarios);
          } else {
            const { data: dataBancoLegacy } = await supabase
              .from("datos_bancarios")
              .select("*")
              .eq("psicologo_id", profesionalId)
              .maybeSingle();
            if (dataBancoLegacy?.numero_cuenta) {
              setBanco(dataBancoLegacy as DatosBancarios);
            }
          }
        }

        // Consentimiento informado (psicólogos)
        if (rolDetectado === "psicologo") {
          const { data: ci } = await supabase
            .from("plantillas_consentimientos")
            .select("id, cuerpo_texto")
            .eq("psicologo_id", profesionalId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          setTieneConsentimiento(true);
          if (ci?.cuerpo_texto) {
            setPlantillaConsentimientoId(ci.id);
            setTextoConsentimiento(ci.cuerpo_texto);
          } else {
            setPlantillaConsentimientoId(null);
            setTextoConsentimiento(CONSENTIMIENTO_PREDETERMINADO);
          }
        }

        // Historia clínica dinámica
        const { data: hd } = await supabase
          .from("plantillas_historias")
          .select("*")
          .eq("creador_id", profesionalId)
          .eq("rol", rolDetectado)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (hd && Array.isArray(hd.campos_json) && hd.campos_json.length > 0) {
          setTieneHistoria(true);
          setPlantillaHistoria({
            id: hd.id,
            titulo: hd.titulo,
            campos: hd.campos_json as CampoHistoriaDinamica[],
          });
        }
      } catch (err: unknown) {
        setErrorCarga(
          err instanceof Error
            ? err.message
            : "Error cargando el perfil del especialista.",
        );
      } finally {
        setCargando(false);
      }
    };

    cargarTodo();
  }, [profesionalId]);

  const copiarCuenta = async () => {
    if (!banco?.numero_cuenta) return;
    await Clipboard.setStringAsync(banco.numero_cuenta);
    setCuentaCopiada(true);
    setTimeout(() => setCuentaCopiada(false), 2000);
  };

  const seleccionarImagenGaleria = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      quality: 0.85,
    });
    if (!res.canceled && res.assets?.[0]) {
      const asset = res.assets[0];
      const ext = asset.uri.split(".").pop()?.toLowerCase() || "jpg";
      const mime =
        asset.mimeType || (ext === "png" ? "image/png" : "image/jpeg");
      setArchivo({
        uri: asset.uri,
        name: asset.fileName || `comprobante.${ext}`,
        mimeType: mime,
        size: asset.fileSize,
      });
      setErrorReserva("");
    }
  };

  const seleccionarArchivoDocumento = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
      copyToCacheDirectory: true,
    });
    if (!res.canceled && res.assets?.[0]) {
      const asset = res.assets[0];
      setArchivo({
        uri: asset.uri,
        name: asset.name || "comprobante.pdf",
        mimeType: asset.mimeType || "application/pdf",
        size: asset.size,
      });
      setErrorReserva("");
    }
  };

  const procesarReservaBase = async () => {
    if (!archivo || !perfil) return;
    if (archivo.size && archivo.size > 5 * 1024 * 1024) {
      setErrorReserva("El comprobante excede los 5MB permitidos.");
      return;
    }

    setProcesando(true);
    setErrorReserva("");

    try {
      const formData = new FormData();
      formData.append("profesional_id", perfil.id_profesional);
      formData.append("rol", perfil.rol);
      formData.append("nombre", nombre.trim());
      formData.append("email", email.trim().toLowerCase());
      formData.append("telefono", telefono.trim());
      formData.append("fecha", formatDateLocal(fechaCita));
      formData.append("hora", formatTimeHHMM(horaCita));
      formData.append("modalidad", modalidadCita);
      formData.append("monto", String(perfil.precio_consulta || 0));
      formData.append("comprobante", {
        uri: archivo.uri,
        name: archivo.name,
        type: archivo.mimeType,
      } as unknown as Blob);

      const response = await fetch(`${API_BASE_URL}/api/pacientes/agendar`, {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as {
        error?: string;
        cita_id?: string;
        paciente_id?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || "Error al procesar tu reserva.");
      }

      setCitaIdGenerada(data.cita_id || null);
      setPacienteIdGenerado(data.paciente_id || null);

      if (
        tieneConsentimiento &&
        perfil.rol === "psicologo" &&
        data.paciente_id
      ) {
        setPasoReserva(3);
      } else if (tieneHistoria && data.paciente_id) {
        setPasoReserva(4);
      } else {
        setPasoReserva(5);
      }
    } catch (err: unknown) {
      setErrorReserva(
        err instanceof Error
          ? err.message
          : "No se pudo conectar con el servidor de reservas.",
      );
    } finally {
      setProcesando(false);
    }
  };

  const procesarConsentimiento = async () => {
    if (!perfil || !citaIdGenerada || !pacienteIdGenerado) {
      setPasoReserva(tieneHistoria ? 4 : 5);
      return;
    }

    if (!firmaFisica && !firmaBase64.startsWith("data:image/")) {
      setErrorReserva(
        "Dibuja tu firma en pantalla o marca la opción de firma presencial.",
      );
      return;
    }

    setProcesando(true);
    setErrorReserva("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/pacientes/agendar`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: "consentimiento",
          cita_id: citaIdGenerada,
          paciente_id: pacienteIdGenerado,
          profesional_id: perfil.id_profesional,
          rol: perfil.rol,
          plantilla_id: plantillaConsentimientoId,
          firma_base64: firmaFisica ? undefined : firmaBase64,
          firma_fisica: firmaFisica,
        }),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(
          data.error || "No se pudo guardar el consentimiento firmado.",
        );
      }

      setPasoReserva(tieneHistoria ? 4 : 5);
    } catch (err: unknown) {
      setErrorReserva(
        err instanceof Error ? err.message : "Error guardando consentimiento.",
      );
    } finally {
      setProcesando(false);
    }
  };

  const procesarHistoriaDinamica = async () => {
    if (
      !perfil ||
      !citaIdGenerada ||
      !pacienteIdGenerado ||
      !plantillaHistoria
    ) {
      setPasoReserva(5);
      return;
    }

    for (const campo of plantillaHistoria.campos) {
      if (campo.requerido) {
        const val = respuestasHistoria[campo.id];
        if (
          val === undefined ||
          val === "" ||
          (typeof val === "boolean" && !val)
        ) {
          setErrorReserva(`Completa el campo obligatorio: "${campo.etiqueta}"`);
          return;
        }
      }
    }

    setProcesando(true);
    setErrorReserva("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/pacientes/agendar`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: "historia_dinamica",
          cita_id: citaIdGenerada,
          paciente_id: pacienteIdGenerado,
          profesional_id: perfil.id_profesional,
          rol: perfil.rol,
          plantilla_id: plantillaHistoria.id,
          respuestas_json: respuestasHistoria,
        }),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "No se pudo guardar la ficha clínica.");
      }

      setPasoReserva(5);
    } catch (err: unknown) {
      setErrorReserva(
        err instanceof Error ? err.message : "Error guardando ficha clínica.",
      );
    } finally {
      setProcesando(false);
    }
  };

  if (cargando) {
    return (
      <SafeAreaView style={styles.centerBox}>
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color="#4f46e5" />
      </SafeAreaView>
    );
  }

  if (errorCarga || !perfil) {
    return (
      <SafeAreaView style={styles.centerBox}>
        <StatusBar barStyle="dark-content" />
        <Ionicons name="alert-circle-outline" size={52} color="#ef4444" />
        <Text style={styles.errorCargaText}>
          {errorCarga || "Perfil no disponible."}
        </Text>
        <TouchableOpacity
          style={styles.backFallbackBtn}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.backFallbackText}>Volver</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const colorTema = perfil.color_marca;
  const nombreBase =
    perfil.nombre_comercial?.trim() ||
    `${perfil.nombres || ""} ${perfil.apellidos || ""}`.trim() ||
    "Especialista Clínico";
  const nombreMostrar =
    perfil.rol === "medico" &&
    !perfil.nombre_comercial?.trim() &&
    !nombreBase.toLowerCase().startsWith("dr.") &&
    !nombreBase.toLowerCase().startsWith("dra.")
      ? `Dr. ${nombreBase}`
      : nombreBase;

  const videoEmbed = getEmbedVideoUrl(perfil.video_presentacion_url);

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colorTema }]}
      edges={["top"]}
    >
      <StatusBar barStyle="light-content" />
      <View style={styles.container}>
        <ScrollView showsVerticalScrollIndicator={false}>
          {/* BANNER CON BOTÓN VOLVER */}
          <View style={[styles.heroBanner, { backgroundColor: colorTema }]}>
            <TouchableOpacity
              style={styles.heroBackBtn}
              onPress={() => navigation.goBack()}
            >
              <Ionicons name="arrow-back" size={22} color="#ffffff" />
            </TouchableOpacity>
          </View>

          {/* AVATAR E INFO PRINCIPAL */}
          <View style={styles.profileHeaderCard}>
            <View style={styles.avatarWrapper}>
              <Text style={[styles.avatarInitial, { color: colorTema }]}>
                {nombreMostrar.charAt(0).toUpperCase()}
              </Text>
            </View>

            <View style={styles.verifiedBadge}>
              <Ionicons name="checkmark-circle" size={14} color="#059669" />
              <Text style={styles.verifiedText}>Verificado por Clinesfera</Text>
            </View>

            <Text style={styles.profileName}>{nombreMostrar}</Text>
            <Text style={[styles.profileSpecialty, { color: colorTema }]}>
              {perfil.especialidad}
            </Text>

            {perfil.eslogan ? (
              <Text style={styles.profileSlogan}>
                &quot;{perfil.eslogan}&quot;
              </Text>
            ) : null}
          </View>

          <View style={styles.contentPadding}>
            {/* BIOGRAFÍA */}
            {perfil.bio ? (
              <View style={styles.sectionCard}>
                <Text style={styles.sectionLabel}>SOBRE MÍ</Text>
                <Text style={styles.bioText}>{perfil.bio}</Text>
              </View>
            ) : null}

            {/* VIDEO DE PRESENTACIÓN */}
            {videoEmbed ? (
              <View style={styles.videoCard}>
                <WebView
                  source={{ uri: videoEmbed }}
                  style={styles.videoWebView}
                  allowsFullscreenVideo
                  javaScriptEnabled
                />
              </View>
            ) : null}

            {/* TARJETA DE CONSULTA Y RESERVA */}
            <View style={styles.serviceCard}>
              <View style={styles.serviceHeader}>
                <View>
                  <Text style={styles.serviceTitle}>
                    Consulta{" "}
                    {perfil.rol === "medico" ? "Médica" : "Psicológica"}
                  </Text>
                  <Text style={styles.serviceMeta}>
                    {perfil.modalidad}
                    {perfil.ciudad ? ` • ${perfil.ciudad}` : ""}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={styles.servicePrice}>
                    ${perfil.precio_consulta.toFixed(2)}
                  </Text>
                  <Text style={styles.serviceCurrency}>USD / SESIÓN</Text>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.bookCtaBtn, { backgroundColor: colorTema }]}
                activeOpacity={0.85}
                onPress={() => {
                  setErrorReserva("");
                  setPasoReserva(1);
                  setModalAbierto(true);
                }}
              >
                <Ionicons name="calendar-outline" size={20} color="#ffffff" />
                <Text style={styles.bookCtaText}>Solicitar Cita</Text>
              </TouchableOpacity>

              <Text style={styles.paymentDisclaimer}>
                Pagos procesados directamente a la cuenta del profesional.
              </Text>
            </View>
          </View>
        </ScrollView>

        {/* MODAL MAESTRO DE RESERVA + ONBOARDING */}
        <Modal
          visible={modalAbierto}
          animationType="slide"
          transparent
          onRequestClose={() => setModalAbierto(false)}
        >
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.modalSheet}
            >
              <View style={styles.modalTopBar}>
                <View style={styles.dotsRow}>
                  {[
                    1,
                    2,
                    ...(tieneConsentimiento ? [3] : []),
                    ...(tieneHistoria ? [4] : []),
                  ].map((step) => (
                    <View
                      key={step}
                      style={[
                        styles.stepDot,
                        pasoReserva >= step && { backgroundColor: colorTema },
                      ]}
                    />
                  ))}
                </View>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => {
                    setModalAbierto(false);
                    setErrorReserva("");
                  }}
                >
                  <Ionicons name="close" size={20} color="#64748b" />
                </TouchableOpacity>
              </View>

              {errorReserva ? (
                <View style={styles.errorBanner}>
                  <Ionicons name="alert-circle" size={18} color="#dc2626" />
                  <Text style={styles.errorBannerText}>{errorReserva}</Text>
                </View>
              ) : null}

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {/* PASO 1: DATOS Y HORARIO */}
                {pasoReserva === 1 && (
                  <View>
                    <Text style={styles.stepTitle}>1. Tus datos y horario</Text>

                    <Text style={styles.inputLabel}>Nombre completo *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Ej. María Gómez"
                      placeholderTextColor="#94a3b8"
                      value={nombre}
                      onChangeText={setNombre}
                    />

                    <Text style={styles.inputLabel}>Correo electrónico *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="tu@correo.com"
                      placeholderTextColor="#94a3b8"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      value={email}
                      onChangeText={setEmail}
                    />

                    <Text style={styles.inputLabel}>Teléfono / WhatsApp</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="0991234567"
                      placeholderTextColor="#94a3b8"
                      keyboardType="phone-pad"
                      value={telefono}
                      onChangeText={setTelefono}
                    />

                    {perfil.modalidad === "Ambas" && (
                      <>
                        <Text style={styles.inputLabel}>Modalidad</Text>
                        <View style={styles.modRow}>
                          {(["Online", "Presencial"] as const).map((mod) => {
                            const activo = modalidadCita === mod;
                            return (
                              <TouchableOpacity
                                key={mod}
                                style={[
                                  styles.modBtn,
                                  activo && {
                                    backgroundColor: colorTema,
                                    borderColor: colorTema,
                                  },
                                ]}
                                onPress={() => setModalidadCita(mod)}
                              >
                                <Text
                                  style={[
                                    styles.modBtnText,
                                    activo && { color: "#ffffff" },
                                  ]}
                                >
                                  {mod}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </>
                    )}

                    <View style={styles.dateRow}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={styles.inputLabel}>Fecha *</Text>
                        <TouchableOpacity
                          style={styles.pickerBtn}
                          onPress={() => setShowDatePicker(true)}
                        >
                          <Ionicons
                            name="calendar-outline"
                            size={18}
                            color={colorTema}
                          />
                          <Text style={styles.pickerBtnText}>
                            {formatDateLocal(fechaCita)}
                          </Text>
                        </TouchableOpacity>
                      </View>
                      <View style={{ flex: 1, marginLeft: 8 }}>
                        <Text style={styles.inputLabel}>Hora *</Text>
                        <TouchableOpacity
                          style={styles.pickerBtn}
                          onPress={() => setShowTimePicker(true)}
                        >
                          <Ionicons
                            name="time-outline"
                            size={18}
                            color={colorTema}
                          />
                          <Text style={styles.pickerBtnText}>
                            {formatTimeHHMM(horaCita)}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>

                    {showDatePicker && (
                      <DateTimePicker
                        value={fechaCita}
                        mode="date"
                        display="default"
                        minimumDate={new Date()}
                        onChange={(_e, d) => {
                          setShowDatePicker(Platform.OS === "ios");
                          if (d) setFechaCita(d);
                        }}
                      />
                    )}

                    {showTimePicker && (
                      <DateTimePicker
                        value={horaCita}
                        mode="time"
                        is24Hour
                        display="default"
                        onChange={(_e, d) => {
                          setShowTimePicker(Platform.OS === "ios");
                          if (d) setHoraCita(d);
                        }}
                      />
                    )}

                    <TouchableOpacity
                      style={[
                        styles.primaryBtn,
                        { backgroundColor: colorTema },
                        (!nombre.trim() || !email.trim()) && { opacity: 0.5 },
                      ]}
                      disabled={!nombre.trim() || !email.trim()}
                      onPress={() => {
                        setErrorReserva("");
                        setPasoReserva(2);
                      }}
                    >
                      <Text style={styles.primaryBtnText}>
                        Siguiente: Pago →
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* PASO 2: DATOS BANCARIOS Y COMPROBANTE */}
                {pasoReserva === 2 && (
                  <View>
                    <Text style={styles.stepTitle}>2. Pago de Consulta</Text>
                    <Text style={styles.stepSubtitle}>
                      Transfiere ${perfil.precio_consulta.toFixed(2)} USD y
                      adjunta tu comprobante.
                    </Text>

                    {banco ? (
                      <View style={styles.bankBox}>
                        <Text style={styles.bankLine}>
                          <Text style={styles.bankKey}>Banco: </Text>
                          {banco.banco}
                        </Text>
                        <Text style={styles.bankLine}>
                          <Text style={styles.bankKey}>Tipo: </Text>
                          {banco.tipo_cuenta}
                        </Text>
                        <View style={styles.accountCopyRow}>
                          <Text style={styles.bankLine}>
                            <Text style={styles.bankKey}>Cuenta: </Text>
                            {banco.numero_cuenta}
                          </Text>
                          <TouchableOpacity
                            style={styles.copyBtn}
                            onPress={copiarCuenta}
                          >
                            <Ionicons
                              name={
                                cuentaCopiada ? "checkmark" : "copy-outline"
                              }
                              size={15}
                              color={colorTema}
                            />
                            <Text
                              style={[styles.copyBtnText, { color: colorTema }]}
                            >
                              {cuentaCopiada ? "Copiado" : "Copiar"}
                            </Text>
                          </TouchableOpacity>
                        </View>
                        <Text style={styles.bankLine}>
                          <Text style={styles.bankKey}>Titular: </Text>
                          {banco.titular}
                        </Text>
                        <Text style={styles.bankLine}>
                          <Text style={styles.bankKey}>ID / RUC: </Text>
                          {banco.identificacion}
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.warningBox}>
                        <Text style={styles.warningText}>
                          Este profesional aún no ha configurado sus datos
                          bancarios públicos.
                        </Text>
                      </View>
                    )}

                    <View style={styles.uploadButtonsRow}>
                      <TouchableOpacity
                        style={styles.uploadOptionBtn}
                        disabled={!banco}
                        onPress={seleccionarImagenGaleria}
                      >
                        <Ionicons
                          name="image-outline"
                          size={20}
                          color={colorTema}
                        />
                        <Text style={styles.uploadOptionText}>Galería</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.uploadOptionBtn}
                        disabled={!banco}
                        onPress={seleccionarArchivoDocumento}
                      >
                        <Ionicons
                          name="document-outline"
                          size={20}
                          color={colorTema}
                        />
                        <Text style={styles.uploadOptionText}>
                          PDF / Archivo
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {archivo ? (
                      <View style={styles.selectedFileBox}>
                        <Ionicons
                          name="checkmark-circle"
                          size={18}
                          color="#10b981"
                        />
                        <Text style={styles.selectedFileName} numberOfLines={1}>
                          {archivo.name}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.actionsRow}>
                      <TouchableOpacity
                        style={styles.secondaryBtn}
                        onPress={() => setPasoReserva(1)}
                      >
                        <Text style={styles.secondaryBtnText}>← Volver</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.primaryBtn,
                          {
                            flex: 1,
                            marginTop: 0,
                            backgroundColor: colorTema,
                          },
                          (!archivo || !banco || procesando) && {
                            opacity: 0.5,
                          },
                        ]}
                        disabled={!archivo || !banco || procesando}
                        onPress={procesarReservaBase}
                      >
                        {procesando ? (
                          <ActivityIndicator color="#ffffff" />
                        ) : (
                          <Text style={styles.primaryBtnText}>
                            Confirmar Cita
                          </Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* PASO 3: CONSENTIMIENTO INFORMADO */}
                {pasoReserva === 3 && tieneConsentimiento && (
                  <View>
                    <Text style={styles.stepTitle}>
                      Consentimiento Informado
                    </Text>
                    <Text style={styles.stepSubtitle}>
                      Léelo y fírmalo en pantalla o marca firma presencial.
                    </Text>

                    <ScrollView
                      style={styles.consentScrollBox}
                      nestedScrollEnabled
                    >
                      <Text style={styles.consentText}>
                        {textoConsentimiento
                          .replace(/\[NOMBRE_PACIENTE\]/g, nombre)
                          .replace(/\[NOMBRE_PROFESIONAL\]/g, nombreMostrar)
                          .replace(
                            /\[FECHA_ACTUAL\]/g,
                            new Date().toLocaleDateString("es-ES"),
                          )}
                      </Text>
                    </ScrollView>

                    {!firmaFisica && (
                      <View style={{ marginBottom: 14 }}>
                        <View style={styles.sigHeaderRow}>
                          <Text style={styles.inputLabel}>
                            Firma táctil en pantalla
                          </Text>
                          <TouchableOpacity
                            onPress={() => {
                              setFirmaBase64("");
                              setSignatureKey((k) => k + 1);
                            }}
                          >
                            <Text
                              style={[
                                styles.clearSigText,
                                { color: colorTema },
                              ]}
                            >
                              Limpiar firma
                            </Text>
                          </TouchableOpacity>
                        </View>
                        <View style={styles.signatureBox}>
                          <WebView
                            key={signatureKey}
                            source={{ html: SIGNATURE_PAD_HTML }}
                            scrollEnabled={false}
                            javaScriptEnabled
                            onMessage={(event) => {
                              const dataUrl = event.nativeEvent.data;
                              if (dataUrl?.startsWith("data:image/")) {
                                setFirmaBase64(dataUrl);
                                setErrorReserva("");
                              }
                            }}
                          />
                        </View>
                      </View>
                    )}

                    <TouchableOpacity
                      style={styles.checkboxRow}
                      onPress={() => setFirmaFisica((prev) => !prev)}
                    >
                      <Ionicons
                        name={firmaFisica ? "checkbox" : "square-outline"}
                        size={22}
                        color={colorTema}
                      />
                      <Text style={styles.checkboxLabel}>
                        Prefiero firmar presencialmente el día de la consulta.
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.primaryBtn,
                        { backgroundColor: colorTema },
                        procesando && { opacity: 0.6 },
                      ]}
                      disabled={procesando}
                      onPress={procesarConsentimiento}
                    >
                      {procesando ? (
                        <ActivityIndicator color="#ffffff" />
                      ) : (
                        <Text style={styles.primaryBtnText}>
                          Aceptar y Continuar →
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                )}

                {/* PASO 4: HISTORIA DINÁMICA */}
                {pasoReserva === 4 && tieneHistoria && plantillaHistoria && (
                  <View>
                    <Text style={styles.stepTitle}>
                      {plantillaHistoria.titulo}
                    </Text>
                    <Text style={styles.stepSubtitle}>
                      Ayuda a tu especialista a preparar tu consulta.
                    </Text>

                    {plantillaHistoria.campos.map((campo) => (
                      <View key={campo.id} style={styles.dynamicFieldCard}>
                        <Text style={styles.dynamicFieldLabel}>
                          {campo.etiqueta}
                          {campo.requerido ? " *" : ""}
                        </Text>

                        {campo.tipo === "texto_corto" && (
                          <TextInput
                            style={styles.input}
                            value={
                              (respuestasHistoria[campo.id] as string) || ""
                            }
                            onChangeText={(t) =>
                              setRespuestasHistoria((p) => ({
                                ...p,
                                [campo.id]: t,
                              }))
                            }
                            placeholder="Tu respuesta..."
                            placeholderTextColor="#94a3b8"
                          />
                        )}

                        {campo.tipo === "parrafo" && (
                          <TextInput
                            style={[styles.input, { minHeight: 84 }]}
                            multiline
                            textAlignVertical="top"
                            value={
                              (respuestasHistoria[campo.id] as string) || ""
                            }
                            onChangeText={(t) =>
                              setRespuestasHistoria((p) => ({
                                ...p,
                                [campo.id]: t,
                              }))
                            }
                            placeholder="Escribe aquí..."
                            placeholderTextColor="#94a3b8"
                          />
                        )}

                        {campo.tipo === "seleccion" && (
                          <View style={styles.optionsWrap}>
                            {(campo.opciones || []).map((op) => {
                              const activo =
                                respuestasHistoria[campo.id] === op;
                              return (
                                <TouchableOpacity
                                  key={op}
                                  style={[
                                    styles.optionChip,
                                    activo && {
                                      backgroundColor: colorTema,
                                      borderColor: colorTema,
                                    },
                                  ]}
                                  onPress={() =>
                                    setRespuestasHistoria((p) => ({
                                      ...p,
                                      [campo.id]: op,
                                    }))
                                  }
                                >
                                  <Text
                                    style={[
                                      styles.optionChipText,
                                      activo && { color: "#ffffff" },
                                    ]}
                                  >
                                    {op}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        )}

                        {campo.tipo === "casilla" && (
                          <TouchableOpacity
                            style={styles.checkboxRow}
                            onPress={() =>
                              setRespuestasHistoria((p) => ({
                                ...p,
                                [campo.id]: !p[campo.id],
                              }))
                            }
                          >
                            <Ionicons
                              name={
                                respuestasHistoria[campo.id]
                                  ? "checkbox"
                                  : "square-outline"
                              }
                              size={22}
                              color={colorTema}
                            />
                            <Text style={styles.checkboxLabel}>Sí</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    ))}

                    <View style={styles.actionsRow}>
                      <TouchableOpacity
                        style={styles.secondaryBtn}
                        onPress={() => setPasoReserva(5)}
                      >
                        <Text style={styles.secondaryBtnText}>Omitir</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.primaryBtn,
                          {
                            flex: 1,
                            marginTop: 0,
                            backgroundColor: "#0f172a",
                          },
                          procesando && { opacity: 0.6 },
                        ]}
                        disabled={procesando}
                        onPress={procesarHistoriaDinamica}
                      >
                        {procesando ? (
                          <ActivityIndicator color="#ffffff" />
                        ) : (
                          <Text style={styles.primaryBtnText}>
                            Guardar Ficha
                          </Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* PASO 5: CONFIRMACIÓN */}
                {pasoReserva === 5 && (
                  <View style={styles.successBox}>
                    <View style={styles.successIconCircle}>
                      <Ionicons name="checkmark" size={44} color="#10b981" />
                    </View>
                    <Text style={styles.successTitle}>¡Todo Listo!</Text>
                    <Text style={styles.successSub}>
                      Tu solicitud de cita, comprobante y expediente previo
                      fueron enviados a {nombreMostrar}.
                    </Text>
                    <TouchableOpacity
                      style={[
                        styles.primaryBtn,
                        { backgroundColor: "#0f172a", width: "100%" },
                      ]}
                      onPress={() => {
                        setModalAbierto(false);
                        setPasoReserva(1);
                        setArchivo(null);
                        setFirmaBase64("");
                        setRespuestasHistoria({});
                      }}
                    >
                      <Text style={styles.primaryBtnText}>
                        Volver al Perfil
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </ScrollView>
            </KeyboardAvoidingView>
          </View>
        </Modal>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { flex: 1, backgroundColor: "#f8fafc" },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    padding: 24,
  },
  errorCargaText: {
    fontSize: 16,
    fontWeight: "800",
    color: "#334155",
    textAlign: "center",
    marginTop: 12,
  },
  backFallbackBtn: {
    marginTop: 20,
    backgroundColor: "#0f172a",
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 12,
  },
  backFallbackText: { color: "#ffffff", fontWeight: "800" },
  heroBanner: {
    height: 112,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  heroBackBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.22)",
    justifyContent: "center",
    alignItems: "center",
  },
  profileHeaderCard: {
    backgroundColor: "#ffffff",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingBottom: 24,
    paddingTop: 50,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  avatarWrapper: {
    position: "absolute",
    top: -42,
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: "#ffffff",
    borderWidth: 4,
    borderColor: "#f8fafc",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
  },
  avatarInitial: { fontSize: 34, fontWeight: "900" },
  verifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#ecfdf5",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#a7f3d0",
    marginBottom: 10,
  },
  verifiedText: { fontSize: 11, fontWeight: "800", color: "#047857" },
  profileName: {
    fontSize: 25,
    fontWeight: "900",
    color: "#0f172a",
    textAlign: "center",
  },
  profileSpecialty: {
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginTop: 4,
  },
  profileSlogan: {
    fontSize: 14,
    fontStyle: "italic",
    color: "#64748b",
    textAlign: "center",
    marginTop: 8,
  },
  contentPadding: { padding: 20, gap: 16, paddingBottom: 40 },
  sectionCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "900",
    color: "#94a3b8",
    letterSpacing: 1,
    marginBottom: 8,
  },
  bioText: { fontSize: 14, color: "#334155", lineHeight: 22 },
  videoCard: {
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "#0f172a",
    height: 210,
  },
  videoWebView: { flex: 1, backgroundColor: "#0f172a" },
  serviceCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  serviceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 18,
  },
  serviceTitle: { fontSize: 18, fontWeight: "900", color: "#0f172a" },
  serviceMeta: {
    fontSize: 13,
    color: "#64748b",
    fontWeight: "600",
    marginTop: 3,
  },
  servicePrice: { fontSize: 26, fontWeight: "900", color: "#0f172a" },
  serviceCurrency: { fontSize: 10, fontWeight: "800", color: "#94a3b8" },
  bookCtaBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
    borderRadius: 14,
  },
  bookCtaText: { color: "#ffffff", fontSize: 16, fontWeight: "900" },
  paymentDisclaimer: {
    fontSize: 11,
    color: "#94a3b8",
    textAlign: "center",
    marginTop: 12,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    maxHeight: "90%",
  },
  modalTopBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  dotsRow: { flexDirection: "row", gap: 6 },
  stepDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#e2e8f0",
  },
  modalCloseBtn: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "700",
    color: "#dc2626",
  },
  stepTitle: {
    fontSize: 21,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 6,
  },
  stepSubtitle: {
    fontSize: 13,
    color: "#64748b",
    marginBottom: 16,
    lineHeight: 19,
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
  modRow: { flexDirection: "row", gap: 10, marginBottom: 14 },
  modBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
    alignItems: "center",
  },
  modBtnText: { fontSize: 14, fontWeight: "700", color: "#64748b" },
  dateRow: { flexDirection: "row", marginBottom: 10 },
  pickerBtn: {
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
  pickerBtnText: { fontSize: 14, fontWeight: "700", color: "#0f172a" },
  bankBox: {
    backgroundColor: "#f8fafc",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 14,
    gap: 5,
  },
  bankLine: { fontSize: 14, color: "#334155" },
  bankKey: { fontWeight: "800", color: "#0f172a" },
  accountCopyRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  copyBtnText: { fontSize: 12, fontWeight: "800" },
  warningBox: {
    backgroundColor: "#fffbeb",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#fde68a",
    marginBottom: 14,
  },
  warningText: { fontSize: 13, fontWeight: "600", color: "#92400e" },
  uploadButtonsRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  uploadOptionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: "#f8fafc",
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#cbd5e1",
  },
  uploadOptionText: { fontSize: 13, fontWeight: "800", color: "#334155" },
  selectedFileBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#ecfdf5",
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
  selectedFileName: {
    flex: 1,
    fontSize: 13,
    fontWeight: "700",
    color: "#047857",
  },
  actionsRow: { flexDirection: "row", gap: 10, marginTop: 6, marginBottom: 12 },
  secondaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 15,
    borderRadius: 14,
    backgroundColor: "#f1f5f9",
    justifyContent: "center",
  },
  secondaryBtnText: { fontSize: 14, fontWeight: "800", color: "#475569" },
  primaryBtn: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    marginBottom: 12,
  },
  primaryBtnText: { color: "#ffffff", fontSize: 15, fontWeight: "900" },
  consentScrollBox: {
    maxHeight: 165,
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 14,
  },
  consentText: { fontSize: 13, color: "#334155", lineHeight: 20 },
  sigHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  clearSigText: { fontSize: 12, fontWeight: "800", marginBottom: 6 },
  signatureBox: {
    height: 150,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#cbd5e1",
    overflow: "hidden",
    backgroundColor: "#ffffff",
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
  },
  checkboxLabel: { flex: 1, fontSize: 13, fontWeight: "700", color: "#334155" },
  dynamicFieldCard: {
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 12,
  },
  dynamicFieldLabel: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 8,
  },
  optionsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  optionChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  optionChipText: { fontSize: 13, fontWeight: "700", color: "#334155" },
  successBox: { alignItems: "center", paddingVertical: 20 },
  successIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "#d1fae5",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  successTitle: { fontSize: 26, fontWeight: "900", color: "#0f172a" },
  successSub: {
    fontSize: 14,
    color: "#64748b",
    textAlign: "center",
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 22,
  },
});
