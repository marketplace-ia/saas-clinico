import React, { useState, useEffect, useCallback, useMemo } from "react";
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
  RefreshControl,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";
type TabConsentimientos = "plantillas" | "firmados";

interface PlantillaConsentimiento {
  id: string;
  psicologo_id: string;
  titulo: string;
  cuerpo_texto: string;
  created_at?: string | null;
}

interface ConsentimientoFirmado {
  id: string;
  plantilla_id?: string | null;
  paciente_id: string;
  psicologo_id: string;
  firma_base64?: string | null;
  fecha_firma?: string | null;
  paciente_nombre?: string;
  paciente_identificacion?: string;
  plantilla_titulo?: string;
  plantilla_texto?: string;
}

interface PacienteSimple {
  id: string;
  nombres?: string | null;
  apellidos?: string | null;
  nombre_completo?: string | null;
  identificacion?: string | null;
}

interface ConsentimientosScreenProps {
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

const VARIABLES_DINAMICAS = [
  { token: "[NOMBRE_PACIENTE]", label: "+ Paciente" },
  { token: "[NOMBRE_PROFESIONAL]", label: "+ Profesional" },
  { token: "[FECHA_ACTUAL]", label: "+ Fecha" },
];

const PLANTILLA_BASE_CLINICA = `CONSENTIMIENTO INFORMADO PARA ATENCIÓN CLÍNICA

Yo, [NOMBRE_PACIENTE], con fecha [FECHA_ACTUAL], declaro de manera libre y voluntaria que he sido informado/a sobre la naturaleza, objetivos, metodología y alcance de las consultas con [NOMBRE_PROFESIONAL].

1. CONFIDENCIALIDAD: Toda la información compartida durante las sesiones es estrictamente confidencial y protegida bajo secreto profesional, salvo las excepciones previstas por la ley ante riesgo inminente para mi integridad o la de terceros.
2. MODALIDAD Y DURACIÓN: Comprendo que las sesiones podrán realizarse de forma presencial o mediante teleconsulta en un entorno privado.
3. CANCELACIONES Y REPROGRAMACIÓN: Me comprometo a notificar cambios o cancelaciones con anticipación razonable.
4. VOLUNTARIEDAD: Entiendo que puedo realizar preguntas en cualquier momento y suspender el proceso cuando lo considere pertinente.

Al firmar este documento confirmo haber leído, comprendido y aceptado los términos descritos.`;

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

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
    .replace(/\n/g, "<br/>");
}

function resolverTextoConsentimiento(
  cuerpo: string,
  nombrePaciente: string,
  nombreProfesional: string,
  fechaTexto: string,
): string {
  return cuerpo
    .replace(/\[NOMBRE_PACIENTE\]/g, nombrePaciente)
    .replace(/\[NOMBRE_PROFESIONAL\]/g, nombreProfesional)
    .replace(/\[FECHA_ACTUAL\]/g, fechaTexto);
}

export default function ConsentimientosScreen({
  route,
  navigation,
}: ConsentimientosScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const isMedico = userRole === "medico";
  const accentColor = isMedico ? "#0d9488" : "#4f46e5";
  const softBgColor = isMedico ? "#ccfbf1" : "#e0e7ff";

  const isFocused = useIsFocused();

  const [userId, setUserId] = useState<string | null>(
    sessionParam?.user?.id ?? null,
  );
  const [nombreProfesional, setNombreProfesional] = useState(
    isMedico ? "Dr. Especialista" : "Psic. Especialista",
  );
  const [activeTab, setActiveTab] = useState<TabConsentimientos>("plantillas");
  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [plantillas, setPlantillas] = useState<PlantillaConsentimiento[]>([]);
  const [firmados, setFirmados] = useState<ConsentimientoFirmado[]>([]);
  const [pacientes, setPacientes] = useState<PacienteSimple[]>([]);
  const [busquedaFirmados, setBusquedaFirmados] = useState("");

  // Modal crear / editar plantilla
  const [modalPlantilla, setModalPlantilla] = useState(false);
  const [plantillaEditandoId, setPlantillaEditandoId] = useState<string | null>(
    null,
  );
  const [tituloPlantilla, setTituloPlantilla] = useState("");
  const [cuerpoPlantilla, setCuerpoPlantilla] = useState("");
  const [guardandoPlantilla, setGuardandoPlantilla] = useState(false);

  // Modal detalle firmado + PDF
  const [firmadoSeleccionado, setFirmadoSeleccionado] =
    useState<ConsentimientoFirmado | null>(null);
  const [exportandoPdf, setExportandoPdf] = useState(false);

  // Modal firma en consultorio
  const [modalFirmarAqui, setModalFirmarAqui] = useState(false);
  const [pacienteFirmaId, setPacienteFirmaId] = useState<string>("");
  const [plantillaFirmaId, setPlantillaFirmaId] = useState<string>("");
  const [firmaBase64, setFirmaBase64] = useState("");
  const [signatureKey, setSignatureKey] = useState(0);
  const [guardandoFirma, setGuardandoFirma] = useState(false);

  const cargarTodo = useCallback(async () => {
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

      const [resPlantillas, resFirmados, resPacientes, resPerfil] =
        await Promise.all([
          supabase
            .from("plantillas_consentimientos")
            .select("*")
            .eq("psicologo_id", uid)
            .order("created_at", { ascending: false }),
          supabase
            .from("consentimientos_firmados")
            .select("*")
            .eq("psicologo_id", uid)
            .order("fecha_firma", { ascending: false }),
          isMedico
            ? supabase
                .from("pacientes")
                .select(
                  "id, nombres, apellidos, nombre_completo, identificacion",
                )
                .eq("medico_id", uid)
                .order("apellidos", { ascending: true })
            : supabase
                .from("pacientes")
                .select(
                  "id, nombres, apellidos, nombre_completo, identificacion",
                )
                .eq("psicologo_id", uid)
                .order("apellidos", { ascending: true }),
          isMedico
            ? supabase
                .from("perfil_medico")
                .select("nombres, apellidos, nombre_comercial")
                .eq("medico_id", uid)
                .maybeSingle()
            : supabase
                .from("perfil_psicologo")
                .select("nombres, apellidos, nombre_comercial")
                .eq("psicologo_id", uid)
                .maybeSingle(),
        ]);

      if (resPerfil.data) {
        const p = resPerfil.data as {
          nombres?: string | null;
          apellidos?: string | null;
          nombre_comercial?: string | null;
        };
        const full = `${p.nombres || ""} ${p.apellidos || ""}`.trim();
        if (full) {
          setNombreProfesional(isMedico ? `Dr. ${full}` : `Psic. ${full}`);
        } else if (p.nombre_comercial) {
          setNombreProfesional(p.nombre_comercial);
        }
      }

      const listaPlantillas = (resPlantillas.data ||
        []) as PlantillaConsentimiento[];
      setPlantillas(listaPlantillas);

      const listaPacientes = (resPacientes.data || []) as PacienteSimple[];
      setPacientes(listaPacientes);

      const mapaPacientes = new Map<string, PacienteSimple>();
      listaPacientes.forEach((pac) => mapaPacientes.set(pac.id, pac));

      const mapaPlantillas = new Map<string, PlantillaConsentimiento>();
      listaPlantillas.forEach((pl) => mapaPlantillas.set(pl.id, pl));

      const listaFirmadosRaw = (resFirmados.data ||
        []) as ConsentimientoFirmado[];

      const enriquecidos: ConsentimientoFirmado[] = listaFirmadosRaw.map(
        (f) => {
          const pac = mapaPacientes.get(f.paciente_id);
          const pl = f.plantilla_id
            ? mapaPlantillas.get(f.plantilla_id)
            : undefined;
          const nombrePac = pac
            ? `${pac.nombres || ""} ${pac.apellidos || ""}`.trim() ||
              pac.nombre_completo ||
              "Paciente"
            : "Paciente";

          return {
            ...f,
            paciente_nombre: nombrePac,
            paciente_identificacion: pac?.identificacion || undefined,
            plantilla_titulo: pl?.titulo || "Consentimiento Informado Estándar",
            plantilla_texto: pl?.cuerpo_texto || PLANTILLA_BASE_CLINICA,
          };
        },
      );

      setFirmados(enriquecidos);
    } catch (error) {
      console.error("Error cargando consentimientos:", error);
    } finally {
      setCargando(false);
      setRefreshing(false);
    }
  }, [sessionParam, isMedico]);

  useEffect(() => {
    if (isFocused) {
      cargarTodo();
    }
  }, [isFocused, cargarTodo]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarTodo();
  };

  // --- CRUD PLANTILLAS ---

  const abrirModalNuevaPlantilla = () => {
    setPlantillaEditandoId(null);
    setTituloPlantilla("Consentimiento Informado Clínico");
    setCuerpoPlantilla(PLANTILLA_BASE_CLINICA);
    setModalPlantilla(true);
  };

  const abrirModalEditarPlantilla = (item: PlantillaConsentimiento) => {
    setPlantillaEditandoId(item.id);
    setTituloPlantilla(item.titulo || "");
    setCuerpoPlantilla(item.cuerpo_texto || "");
    setModalPlantilla(true);
  };

  const guardarPlantilla = async () => {
    const tituloLimpio = tituloPlantilla.trim();
    const cuerpoLimpio = cuerpoPlantilla.trim();

    if (!tituloLimpio || !cuerpoLimpio) {
      Alert.alert(
        "Campos requeridos",
        "Ingresa un título y el texto legal del consentimiento.",
      );
      return;
    }

    if (!userId) return;

    setGuardandoPlantilla(true);
    try {
      if (plantillaEditandoId) {
        const { error } = await supabase
          .from("plantillas_consentimientos")
          .update({
            titulo: tituloLimpio,
            cuerpo_texto: cuerpoLimpio,
          })
          .eq("id", plantillaEditandoId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("plantillas_consentimientos")
          .insert([
            {
              psicologo_id: userId,
              titulo: tituloLimpio,
              cuerpo_texto: cuerpoLimpio,
            },
          ]);
        if (error) throw error;
      }

      setModalPlantilla(false);
      await cargarTodo();
      Alert.alert(
        "Plantilla guardada",
        "Tu plantilla de consentimiento quedó actualizada.",
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo guardar la plantilla.";
      Alert.alert("Error", msg);
    } finally {
      setGuardandoPlantilla(false);
    }
  };

  const eliminarPlantilla = (item: PlantillaConsentimiento) => {
    Alert.alert(
      "Eliminar Plantilla",
      `¿Deseas eliminar "${item.titulo}"? Los consentimientos ya firmados no se borrarán.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: async () => {
            try {
              const { error } = await supabase
                .from("plantillas_consentimientos")
                .delete()
                .eq("id", item.id);
              if (error) throw error;
              setPlantillas((prev) => prev.filter((p) => p.id !== item.id));
            } catch (err: unknown) {
              Alert.alert(
                "Error",
                err instanceof Error
                  ? err.message
                  : "No se pudo eliminar la plantilla.",
              );
            }
          },
        },
      ],
    );
  };

  // --- FIRMA PRESENCIAL EN CONSULTORIO ---

  const abrirModalFirmarAqui = () => {
    if (pacientes.length === 0) {
      Alert.alert(
        "Sin pacientes",
        "Primero registra al menos un paciente para poder recabar su firma.",
      );
      return;
    }

    setPacienteFirmaId(pacientes[0].id);
    setPlantillaFirmaId(plantillas[0]?.id || "");
    setFirmaBase64("");
    setSignatureKey((k) => k + 1);
    setModalFirmarAqui(true);
  };

  const guardarFirmaEnConsultorio = async () => {
    if (!userId || !pacienteFirmaId) return;

    if (!firmaBase64.startsWith("data:image/")) {
      Alert.alert(
        "Firma requerida",
        "Pide al paciente que dibuje su firma dentro del recuadro antes de guardar.",
      );
      return;
    }

    setGuardandoFirma(true);
    try {
      const { error } = await supabase.from("consentimientos_firmados").insert([
        {
          plantilla_id: plantillaFirmaId || null,
          paciente_id: pacienteFirmaId,
          psicologo_id: userId,
          firma_base64: firmaBase64,
          fecha_firma: new Date().toISOString(),
        },
      ]);

      if (error) throw error;

      setModalFirmarAqui(false);
      setActiveTab("firmados");
      await cargarTodo();
      Alert.alert(
        "Consentimiento registrado",
        "La firma digital del paciente fue guardada correctamente.",
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo guardar el consentimiento firmado.";
      Alert.alert("Error", msg);
    } finally {
      setGuardandoFirma(false);
    }
  };

  // --- EXPORTAR CONSENTIMIENTO FIRMADO A PDF ---

  const exportarConsentimientoPdf = async (item: ConsentimientoFirmado) => {
    setExportandoPdf(true);
    try {
      const fechaTexto = formatearFecha(item.fecha_firma);
      const textoResuelto = resolverTextoConsentimiento(
        item.plantilla_texto || PLANTILLA_BASE_CLINICA,
        item.paciente_nombre || "Paciente",
        nombreProfesional,
        fechaTexto,
      );

      const esFirmaImagen =
        Boolean(item.firma_base64) &&
        String(item.firma_base64).startsWith("data:image/");

      const bloqueFirmaHtml = esFirmaImagen
        ? `<img src="${item.firma_base64}" style="max-height:110px; max-width:260px; object-fit:contain; display:block; margin:0 auto 6px auto;" />`
        : `<div style="padding:18px; color:#475569; font-style:italic;">Aceptación registrada para firma presencial en consultorio</div>`;

      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8" />
            <style>
              body { font-family: Helvetica, Arial, sans-serif; color: #0f172a; padding: 28px; font-size: 13px; line-height: 1.6; }
              .header { border-bottom: 3px solid ${accentColor}; padding-bottom: 12px; margin-bottom: 20px; }
              h1 { color: ${accentColor}; font-size: 18px; margin: 0 0 6px 0; }
              .meta { font-size: 12px; color: #475569; }
              .body-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px; margin-bottom: 28px; }
              .sig-section { text-align: center; margin-top: 24px; }
              .sig-line { width: 250px; border-top: 1.5px solid #334155; margin: 8px auto 6px auto; }
              .footer { margin-top: 32px; font-size: 10px; color: #94a3b8; text-align: center; }
            </style>
          </head>
          <body>
            <div class="header">
              <h1>${escaparHtml(item.plantilla_titulo || "Consentimiento Informado")}</h1>
              <div class="meta">
                <strong>Paciente:</strong> ${escaparHtml(item.paciente_nombre || "Paciente")}<br/>
                ${item.paciente_identificacion ? `<strong>Identificación:</strong> ${escaparHtml(item.paciente_identificacion)}<br/>` : ""}
                <strong>Profesional:</strong> ${escaparHtml(nombreProfesional)}<br/>
                <strong>Fecha de firma:</strong> ${escaparHtml(fechaTexto)}
              </div>
            </div>

            <div class="body-box">
              ${escaparHtml(textoResuelto)}
            </div>

            <div class="sig-section">
              ${bloqueFirmaHtml}
              <div class="sig-line"></div>
              <div><strong>${escaparHtml(item.paciente_nombre || "Paciente")}</strong></div>
              <div style="font-size:11px; color:#64748b;">Firma del Paciente</div>
            </div>

            <div class="footer">
              Documento legal respaldado en Clinesfera • ID de registro: ${escaparHtml(item.id)}
            </div>
          </body>
        </html>
      `;

      const { uri } = await Print.printToFileAsync({ html });
      const disponible = await Sharing.isAvailableAsync();
      if (disponible) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: `Consentimiento - ${item.paciente_nombre || "Paciente"}`,
        });
      } else {
        await Print.printAsync({ html });
      }
    } catch (err: unknown) {
      Alert.alert(
        "Error exportando PDF",
        err instanceof Error ? err.message : "Intenta nuevamente.",
      );
    } finally {
      setExportandoPdf(false);
    }
  };

  const firmadosFiltrados = useMemo(() => {
    const q = busquedaFirmados.trim().toLowerCase();
    if (!q) return firmados;
    return firmados.filter((f) =>
      `${f.paciente_nombre || ""} ${f.plantilla_titulo || ""} ${f.paciente_identificacion || ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [firmados, busquedaFirmados]);

  const plantillaParaFirma = useMemo(() => {
    return (
      plantillas.find((p) => p.id === plantillaFirmaId) || plantillas[0] || null
    );
  }, [plantillas, plantillaFirmaId]);

  const pacienteParaFirma = useMemo(() => {
    return pacientes.find((p) => p.id === pacienteFirmaId) || null;
  }, [pacientes, pacienteFirmaId]);

  if (cargando) {
    return (
      <SafeAreaView style={styles.centerBox}>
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
            style={styles.iconBtn}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="arrow-back" size={22} color="#0f172a" />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Consentimientos</Text>
            <Text style={styles.headerSub}>Plantillas y firmas legales</Text>
          </View>

          {activeTab === "plantillas" ? (
            <TouchableOpacity
              style={[styles.headerActionBtn, { backgroundColor: accentColor }]}
              onPress={abrirModalNuevaPlantilla}
            >
              <Text style={styles.headerActionText}>+ Plantilla</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.headerActionBtn, { backgroundColor: accentColor }]}
              onPress={abrirModalFirmarAqui}
            >
              <Text style={styles.headerActionText}>+ Firmar</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* TABS */}
        <View style={styles.tabsRow}>
          <TouchableOpacity
            style={[
              styles.tabBtn,
              activeTab === "plantillas" && {
                backgroundColor: softBgColor,
                borderColor: accentColor,
              },
            ]}
            onPress={() => setActiveTab("plantillas")}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "plantillas" && {
                  color: accentColor,
                  fontWeight: "800",
                },
              ]}
            >
              Plantillas ({plantillas.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabBtn,
              activeTab === "firmados" && {
                backgroundColor: softBgColor,
                borderColor: accentColor,
              },
            ]}
            onPress={() => setActiveTab("firmados")}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "firmados" && {
                  color: accentColor,
                  fontWeight: "800",
                },
              ]}
            >
              Firmados ({firmados.length})
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === "plantillas" ? (
          <FlatList
            data={plantillas}
            keyExtractor={(item) => item.id}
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
              <View
                style={[styles.infoBanner, { backgroundColor: softBgColor }]}
              >
                <Ionicons
                  name="shield-checkmark-outline"
                  size={20}
                  color={accentColor}
                />
                <Text style={styles.infoBannerText}>
                  La plantilla más reciente se presenta automáticamente a tus
                  pacientes durante la reserva online para que puedan leerla y
                  firmarla.
                </Text>
              </View>
            }
            ListEmptyComponent={
              <View style={styles.emptyCard}>
                <Ionicons
                  name="document-text-outline"
                  size={50}
                  color="#cbd5e1"
                />
                <Text style={styles.emptyTitle}>
                  Sin plantillas personalizadas
                </Text>
                <Text style={styles.emptySub}>
                  Actualmente se usa el consentimiento estándar de Clinesfera.
                  Crea una plantilla propia para adaptar tus cláusulas.
                </Text>
                <TouchableOpacity
                  style={[styles.emptyCta, { backgroundColor: accentColor }]}
                  onPress={abrirModalNuevaPlantilla}
                >
                  <Text style={styles.emptyCtaText}>
                    + Crear Plantilla Propia
                  </Text>
                </TouchableOpacity>
              </View>
            }
            renderItem={({ item, index }) => (
              <TouchableOpacity
                style={styles.card}
                activeOpacity={0.8}
                onPress={() => abrirModalEditarPlantilla(item)}
              >
                <View style={styles.cardTop}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <View style={styles.titleRow}>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {item.titulo}
                      </Text>
                      {index === 0 ? (
                        <View
                          style={[
                            styles.activeBadge,
                            { backgroundColor: softBgColor },
                          ]}
                        >
                          <Text
                            style={[
                              styles.activeBadgeText,
                              { color: accentColor },
                            ]}
                          >
                            Activa
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.cardDate}>
                      Creada: {formatearFecha(item.created_at)}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={styles.trashBtn}
                    onPress={() => eliminarPlantilla(item)}
                  >
                    <Ionicons name="trash-outline" size={17} color="#dc2626" />
                  </TouchableOpacity>
                </View>

                <Text style={styles.cardExcerpt} numberOfLines={3}>
                  {item.cuerpo_texto}
                </Text>
              </TouchableOpacity>
            )}
          />
        ) : (
          <View style={{ flex: 1 }}>
            <View style={styles.searchWrap}>
              <View style={styles.searchBox}>
                <Ionicons name="search" size={18} color="#94a3b8" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Buscar por paciente o cédula..."
                  placeholderTextColor="#94a3b8"
                  value={busquedaFirmados}
                  onChangeText={setBusquedaFirmados}
                />
              </View>
            </View>

            <FlatList
              data={firmadosFiltrados}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContainer}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={accentColor}
                />
              }
              ListEmptyComponent={
                <View style={styles.emptyCard}>
                  <Ionicons name="create-outline" size={50} color="#cbd5e1" />
                  <Text style={styles.emptyTitle}>
                    Sin consentimientos firmados
                  </Text>
                  <Text style={styles.emptySub}>
                    Aquí aparecerán los consentimientos firmados online por tus
                    pacientes o recabados directamente en consultorio.
                  </Text>
                  <TouchableOpacity
                    style={[styles.emptyCta, { backgroundColor: accentColor }]}
                    onPress={abrirModalFirmarAqui}
                  >
                    <Text style={styles.emptyCtaText}>
                      + Recabar Firma Ahora
                    </Text>
                  </TouchableOpacity>
                </View>
              }
              renderItem={({ item }) => {
                const tieneFirmaImg =
                  Boolean(item.firma_base64) &&
                  String(item.firma_base64).startsWith("data:image/");

                return (
                  <TouchableOpacity
                    style={styles.card}
                    activeOpacity={0.8}
                    onPress={() => setFirmadoSeleccionado(item)}
                  >
                    <View style={styles.cardTop}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {item.paciente_nombre}
                        </Text>
                        <Text style={styles.cardSub} numberOfLines={1}>
                          {item.plantilla_titulo}
                        </Text>
                        <Text style={styles.cardDate}>
                          Firmado: {formatearFecha(item.fecha_firma)}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.activeBadge,
                          {
                            backgroundColor: tieneFirmaImg
                              ? "#dcfce7"
                              : "#fef3c7",
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.activeBadgeText,
                            { color: tieneFirmaImg ? "#166534" : "#92400e" },
                          ]}
                        >
                          {tieneFirmaImg ? "Firma Digital" : "Presencial"}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        )}

        {/* MODAL CREAR / EDITAR PLANTILLA */}
        <Modal
          visible={modalPlantilla}
          animationType="slide"
          transparent
          onRequestClose={() => setModalPlantilla(false)}
        >
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.modalSheet}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {plantillaEditandoId
                    ? "Editar Plantilla"
                    : "Nueva Plantilla Legal"}
                </Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalPlantilla(false)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={styles.inputLabel}>Título del Documento *</Text>
                <TextInput
                  style={styles.input}
                  value={tituloPlantilla}
                  onChangeText={setTituloPlantilla}
                  placeholder="Ej. Consentimiento Informado Terapia Adultos"
                  placeholderTextColor="#94a3b8"
                />

                <Text style={styles.inputLabel}>
                  Insertar Variables Automáticas
                </Text>
                <View style={styles.varsRow}>
                  {VARIABLES_DINAMICAS.map((v) => (
                    <TouchableOpacity
                      key={v.token}
                      style={[styles.varChip, { backgroundColor: softBgColor }]}
                      onPress={() =>
                        setCuerpoPlantilla((prev) => `${prev} ${v.token}`)
                      }
                    >
                      <Text
                        style={[styles.varChipText, { color: accentColor }]}
                      >
                        {v.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.inputLabel}>
                  Cuerpo del Consentimiento *
                </Text>
                <TextInput
                  style={[styles.input, styles.textAreaLarge]}
                  value={cuerpoPlantilla}
                  onChangeText={setCuerpoPlantilla}
                  multiline
                  textAlignVertical="top"
                  placeholder="Redacta aquí los términos de confidencialidad y atención..."
                  placeholderTextColor="#94a3b8"
                />

                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    { backgroundColor: accentColor },
                    guardandoPlantilla && { opacity: 0.65 },
                  ]}
                  onPress={guardarPlantilla}
                  disabled={guardandoPlantilla}
                >
                  {guardandoPlantilla ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitBtnText}>Guardar Plantilla</Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </KeyboardAvoidingView>
          </View>
        </Modal>

        {/* MODAL DETALLE DE CONSENTIMIENTO FIRMADO */}
        <Modal
          visible={!!firmadoSeleccionado}
          animationType="slide"
          transparent
          onRequestClose={() => setFirmadoSeleccionado(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Respaldo Firmado</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setFirmadoSeleccionado(null)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              {firmadoSeleccionado ? (
                <ScrollView showsVerticalScrollIndicator={false}>
                  <Text style={styles.detailTitle}>
                    {firmadoSeleccionado.plantilla_titulo}
                  </Text>
                  <Text style={styles.detailMeta}>
                    Paciente: {firmadoSeleccionado.paciente_nombre} •{" "}
                    {formatearFecha(firmadoSeleccionado.fecha_firma)}
                  </Text>

                  <View style={styles.legalPreviewBox}>
                    <Text style={styles.legalPreviewText}>
                      {resolverTextoConsentimiento(
                        firmadoSeleccionado.plantilla_texto ||
                          PLANTILLA_BASE_CLINICA,
                        firmadoSeleccionado.paciente_nombre || "Paciente",
                        nombreProfesional,
                        formatearFecha(firmadoSeleccionado.fecha_firma),
                      )}
                    </Text>
                  </View>

                  <Text style={styles.inputLabel}>Firma Registrada</Text>
                  <View style={styles.sigPreviewBox}>
                    {firmadoSeleccionado.firma_base64 &&
                    firmadoSeleccionado.firma_base64.startsWith(
                      "data:image/",
                    ) ? (
                      <Image
                        source={{ uri: firmadoSeleccionado.firma_base64 }}
                        style={styles.sigImage}
                        resizeMode="contain"
                      />
                    ) : (
                      <Text style={styles.sigFallbackText}>
                        Registrado para firma presencial en consultorio
                      </Text>
                    )}
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.submitBtn,
                      { backgroundColor: accentColor },
                      exportandoPdf && { opacity: 0.65 },
                    ]}
                    onPress={() =>
                      exportarConsentimientoPdf(firmadoSeleccionado)
                    }
                    disabled={exportandoPdf}
                  >
                    {exportandoPdf ? (
                      <ActivityIndicator color="#ffffff" />
                    ) : (
                      <View style={styles.btnIconRow}>
                        <Ionicons
                          name="share-outline"
                          size={19}
                          color="#ffffff"
                        />
                        <Text style={styles.submitBtnText}>
                          Exportar y Compartir PDF
                        </Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </ScrollView>
              ) : null}
            </View>
          </View>
        </Modal>

        {/* MODAL FIRMA EN CONSULTORIO */}
        <Modal
          visible={modalFirmarAqui}
          animationType="slide"
          transparent
          onRequestClose={() => setModalFirmarAqui(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Firma en Consultorio</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalFirmarAqui(false)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={styles.inputLabel}>1. Selecciona Paciente *</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, marginBottom: 14 }}
                >
                  {pacientes.map((pac) => {
                    const activo = pacienteFirmaId === pac.id;
                    const label =
                      `${pac.nombres || ""} ${pac.apellidos || ""}`.trim() ||
                      pac.nombre_completo ||
                      "Paciente";
                    return (
                      <TouchableOpacity
                        key={pac.id}
                        style={[
                          styles.selectChip,
                          activo && {
                            backgroundColor: accentColor,
                            borderColor: accentColor,
                          },
                        ]}
                        onPress={() => setPacienteFirmaId(pac.id)}
                      >
                        <Text
                          style={[
                            styles.selectChipText,
                            activo && { color: "#ffffff" },
                          ]}
                        >
                          {label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {plantillas.length > 0 ? (
                  <>
                    <Text style={styles.inputLabel}>2. Plantilla Legal</Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 8, marginBottom: 14 }}
                    >
                      {plantillas.map((pl) => {
                        const activo = plantillaFirmaId === pl.id;
                        return (
                          <TouchableOpacity
                            key={pl.id}
                            style={[
                              styles.selectChip,
                              activo && {
                                backgroundColor: accentColor,
                                borderColor: accentColor,
                              },
                            ]}
                            onPress={() => setPlantillaFirmaId(pl.id)}
                          >
                            <Text
                              style={[
                                styles.selectChipText,
                                activo && { color: "#ffffff" },
                              ]}
                            >
                              {pl.titulo}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </>
                ) : null}

                <Text style={styles.inputLabel}>Lectura del Documento</Text>
                <ScrollView style={styles.miniLegalScroll} nestedScrollEnabled>
                  <Text style={styles.legalPreviewText}>
                    {resolverTextoConsentimiento(
                      plantillaParaFirma?.cuerpo_texto ||
                        PLANTILLA_BASE_CLINICA,
                      pacienteParaFirma
                        ? `${pacienteParaFirma.nombres || ""} ${pacienteParaFirma.apellidos || ""}`.trim() ||
                            pacienteParaFirma.nombre_completo ||
                            "Paciente"
                        : "Paciente",
                      nombreProfesional,
                      formatearFecha(new Date().toISOString()),
                    )}
                  </Text>
                </ScrollView>

                <View style={styles.sigPadHeader}>
                  <Text style={styles.inputLabel}>Firma del Paciente *</Text>
                  <TouchableOpacity
                    onPress={() => {
                      setFirmaBase64("");
                      setSignatureKey((k) => k + 1);
                    }}
                  >
                    <Text style={[styles.clearSigText, { color: accentColor }]}>
                      Limpiar
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.signaturePadBox}>
                  <WebView
                    key={signatureKey}
                    source={{ html: SIGNATURE_PAD_HTML }}
                    scrollEnabled={false}
                    javaScriptEnabled
                    onMessage={(event) => {
                      const dataUrl = event.nativeEvent.data;
                      if (dataUrl?.startsWith("data:image/")) {
                        setFirmaBase64(dataUrl);
                      }
                    }}
                  />
                </View>

                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    { backgroundColor: accentColor },
                    guardandoFirma && { opacity: 0.65 },
                  ]}
                  onPress={guardarFirmaEnConsultorio}
                  disabled={guardandoFirma}
                >
                  {guardandoFirma ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitBtnText}>
                      Guardar Consentimiento Firmado
                    </Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </View>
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
  headerActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  headerActionText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  tabsRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
    alignItems: "center",
  },
  tabText: { fontSize: 13, fontWeight: "700", color: "#64748b" },
  listContainer: { padding: 20, paddingBottom: 40 },
  infoBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 14,
    borderRadius: 14,
    marginBottom: 16,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    color: "#0f172a",
    lineHeight: 18,
  },
  searchWrap: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 4 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: "#0f172a" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 12,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: "#0f172a",
    flexShrink: 1,
  },
  cardSub: { fontSize: 13, fontWeight: "600", color: "#475569", marginTop: 2 },
  cardDate: { fontSize: 11, color: "#94a3b8", marginTop: 3, fontWeight: "600" },
  cardExcerpt: {
    fontSize: 13,
    color: "#64748b",
    lineHeight: 19,
    marginTop: 10,
  },
  activeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  activeBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  trashBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#fef2f2",
    justifyContent: "center",
    alignItems: "center",
  },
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
    backgroundColor: "rgba(15, 23, 42, 0.58)",
    justifyContent: "flex-end",
  },
  modalSheet: {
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
    marginBottom: 16,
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
  textAreaLarge: { minHeight: 190 },
  varsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  varChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  varChipText: { fontSize: 12, fontWeight: "800" },
  submitBtn: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  submitBtnText: { color: "#ffffff", fontSize: 15, fontWeight: "900" },
  btnIconRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  detailTitle: { fontSize: 18, fontWeight: "900", color: "#0f172a" },
  detailMeta: {
    fontSize: 13,
    fontWeight: "600",
    color: "#64748b",
    marginTop: 4,
    marginBottom: 14,
  },
  legalPreviewBox: {
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 16,
  },
  legalPreviewText: { fontSize: 13, color: "#334155", lineHeight: 20 },
  sigPreviewBox: {
    height: 120,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#ffffff",
    justifyContent: "center",
    alignItems: "center",
    padding: 10,
    marginBottom: 18,
  },
  sigImage: { width: "100%", height: "100%" },
  sigFallbackText: {
    fontSize: 13,
    fontStyle: "italic",
    color: "#64748b",
    textAlign: "center",
  },
  selectChip: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  selectChipText: { fontSize: 13, fontWeight: "700", color: "#334155" },
  miniLegalScroll: {
    maxHeight: 130,
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 14,
  },
  sigPadHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  clearSigText: { fontSize: 12, fontWeight: "800", marginBottom: 6 },
  signaturePadBox: {
    height: 155,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#cbd5e1",
    overflow: "hidden",
    backgroundColor: "#ffffff",
    marginBottom: 16,
  },
});
