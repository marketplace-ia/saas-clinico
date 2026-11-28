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
  Switch,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";
type TabConstructor = "plantillas" | "respuestas";
type TipoCampo = "texto_corto" | "parrafo" | "seleccion" | "casilla";

interface CampoHistoriaDinamica {
  id: string;
  tipo: TipoCampo;
  etiqueta: string;
  requerido: boolean;
  opciones?: string[];
}

interface PlantillaHistoriaRow {
  id: string;
  creador_id: string;
  rol: string;
  titulo: string;
  campos_json: CampoHistoriaDinamica[];
  created_at?: string | null;
}

interface RespuestaHistoriaRow {
  id: string;
  plantilla_id: string;
  paciente_id: string;
  profesional_id: string;
  respuestas_json: Record<string, string | boolean | string[]>;
  created_at?: string | null;
  paciente_nombre?: string;
  paciente_identificacion?: string;
  plantilla_titulo?: string;
  plantilla_campos?: CampoHistoriaDinamica[];
}

interface PacienteSimple {
  id: string;
  nombres?: string | null;
  apellidos?: string | null;
  nombre_completo?: string | null;
  identificacion?: string | null;
}

interface ConstructorHistoriasScreenProps {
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

const TIPOS_CAMPO: {
  key: TipoCampo;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: "texto_corto", label: "Texto corto", icon: "text-outline" },
  { key: "parrafo", label: "Párrafo", icon: "document-text-outline" },
  { key: "seleccion", label: "Selección", icon: "list-outline" },
  { key: "casilla", label: "Sí / No", icon: "checkbox-outline" },
];

function obtenerPlantillaSugerida(isMedico: boolean): {
  titulo: string;
  campos: CampoHistoriaDinamica[];
} {
  if (isMedico) {
    return {
      titulo: "Ficha Pre-Consulta Médica",
      campos: [
        {
          id: "motivo_principal",
          tipo: "parrafo",
          etiqueta:
            "¿Cuál es el motivo principal de tu consulta y desde cuándo iniciaron los síntomas?",
          requerido: true,
        },
        {
          id: "alergias_meds",
          tipo: "texto_corto",
          etiqueta:
            "¿Tienes alergias a medicamentos o alimentos? (Especifica o escribe Ninguna)",
          requerido: true,
        },
        {
          id: "medicacion_actual",
          tipo: "parrafo",
          etiqueta:
            "¿Tomas alguna medicación actualmente? Indica nombre y dosis",
          requerido: false,
        },
        {
          id: "enfermedades_previas",
          tipo: "seleccion",
          etiqueta: "Antecedentes crónicos relevantes",
          requerido: false,
          opciones: [
            "Ninguno",
            "Hipertensión",
            "Diabetes",
            "Asma / Alergias",
            "Otro",
          ],
        },
        {
          id: "cirugias_previas",
          tipo: "casilla",
          etiqueta:
            "¿Has tenido hospitalizaciones o cirugías en los últimos 2 años?",
          requerido: false,
        },
      ],
    };
  }

  return {
    titulo: "Ficha de Ingreso Psicológico",
    campos: [
      {
        id: "motivo_consulta",
        tipo: "parrafo",
        etiqueta: "¿Qué te motiva a agendar esta consulta hoy?",
        requerido: true,
      },
      {
        id: "terapia_previa",
        tipo: "casilla",
        etiqueta:
          "¿Has asistido anteriormente a terapia psicológica o psiquiátrica?",
        requerido: false,
      },
      {
        id: "estado_animo_reciente",
        tipo: "seleccion",
        etiqueta:
          "¿Cómo describirías tu nivel de estrés o malestar las últimas 2 semanas?",
        requerido: true,
        opciones: ["Leve", "Moderado", "Alto", "Muy intenso"],
      },
      {
        id: "red_apoyo",
        tipo: "texto_corto",
        etiqueta:
          "¿Con quién vives o quién conforma tu principal red de apoyo?",
        requerido: false,
      },
      {
        id: "objetivo_proceso",
        tipo: "parrafo",
        etiqueta: "¿Qué te gustaría lograr con este proceso terapéutico?",
        requerido: false,
      },
    ],
  };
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

function formatearValorRespuesta(
  valor: string | boolean | string[] | undefined,
): string {
  if (valor === undefined || valor === null || valor === "")
    return "Sin respuesta";
  if (typeof valor === "boolean") return valor ? "Sí" : "No";
  if (Array.isArray(valor))
    return valor.length > 0 ? valor.join(", ") : "Sin respuesta";
  return String(valor);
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

function etiquetaTipoCampo(tipo: TipoCampo): string {
  const found = TIPOS_CAMPO.find((t) => t.key === tipo);
  return found ? found.label : tipo;
}

export default function ConstructorHistoriasScreen({
  route,
  navigation,
}: ConstructorHistoriasScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const isMedico = userRole === "medico";
  const rolDb = isMedico ? "medico" : "psicologo";
  const accentColor = isMedico ? "#0d9488" : "#4f46e5";
  const softBgColor = isMedico ? "#ccfbf1" : "#e0e7ff";

  const isFocused = useIsFocused();

  const [userId, setUserId] = useState<string | null>(
    sessionParam?.user?.id ?? null,
  );
  const [activeTab, setActiveTab] = useState<TabConstructor>("plantillas");
  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [plantillas, setPlantillas] = useState<PlantillaHistoriaRow[]>([]);
  const [respuestas, setRespuestas] = useState<RespuestaHistoriaRow[]>([]);
  const [busquedaRespuestas, setBusquedaRespuestas] = useState("");

  // Modal constructor de plantilla
  const [modalBuilder, setModalBuilder] = useState(false);
  const [vistaPrevia, setVistaPrevia] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [tituloPlantilla, setTituloPlantilla] = useState("");
  const [campos, setCampos] = useState<CampoHistoriaDinamica[]>([]);
  const [opcionesTextoMap, setOpcionesTextoMap] = useState<
    Record<string, string>
  >({});
  const [guardando, setGuardando] = useState(false);

  // Modal detalle de respuesta
  const [respuestaSeleccionada, setRespuestaSeleccionada] =
    useState<RespuestaHistoriaRow | null>(null);
  const [exportandoPdf, setExportandoPdf] = useState(false);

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

      const [resPlantillas, resRespuestas, resPacientes] = await Promise.all([
        supabase
          .from("plantillas_historias")
          .select("*")
          .eq("creador_id", uid)
          .eq("rol", rolDb)
          .order("created_at", { ascending: false }),
        supabase
          .from("historias_dinamicas_pacientes")
          .select("*")
          .eq("profesional_id", uid)
          .order("created_at", { ascending: false }),
        isMedico
          ? supabase
              .from("pacientes")
              .select("id, nombres, apellidos, nombre_completo, identificacion")
              .eq("medico_id", uid)
          : supabase
              .from("pacientes")
              .select("id, nombres, apellidos, nombre_completo, identificacion")
              .eq("psicologo_id", uid),
      ]);

      const listaPlantillas = (resPlantillas.data || []).map((row) => ({
        ...(row as PlantillaHistoriaRow),
        campos_json: Array.isArray(row.campos_json)
          ? (row.campos_json as CampoHistoriaDinamica[])
          : [],
      }));
      setPlantillas(listaPlantillas);

      const mapaPacientes = new Map<string, PacienteSimple>();
      ((resPacientes.data || []) as PacienteSimple[]).forEach((p) =>
        mapaPacientes.set(p.id, p),
      );

      const mapaPlantillas = new Map<string, PlantillaHistoriaRow>();
      listaPlantillas.forEach((pl) => mapaPlantillas.set(pl.id, pl));

      const enriquecidas: RespuestaHistoriaRow[] = (
        (resRespuestas.data || []) as RespuestaHistoriaRow[]
      ).map((r) => {
        const pac = mapaPacientes.get(r.paciente_id);
        const pl = mapaPlantillas.get(r.plantilla_id);
        const nombrePac = pac
          ? `${pac.nombres || ""} ${pac.apellidos || ""}`.trim() ||
            pac.nombre_completo ||
            "Paciente"
          : "Paciente";

        return {
          ...r,
          paciente_nombre: nombrePac,
          paciente_identificacion: pac?.identificacion || undefined,
          plantilla_titulo: pl?.titulo || "Ficha Pre-Consulta",
          plantilla_campos: pl?.campos_json || [],
        };
      });

      setRespuestas(enriquecidas);
    } catch (error) {
      console.error("Error cargando constructor de historias:", error);
    } finally {
      setCargando(false);
      setRefreshing(false);
    }
  }, [sessionParam, rolDb, isMedico]);

  useEffect(() => {
    if (isFocused) {
      cargarTodo();
    }
  }, [isFocused, cargarTodo]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarTodo();
  };

  // --- ACCIONES DEL CONSTRUCTOR ---

  const sincronizarMapaOpciones = (listaCampos: CampoHistoriaDinamica[]) => {
    const mapa: Record<string, string> = {};
    listaCampos.forEach((c) => {
      if (c.tipo === "seleccion") {
        mapa[c.id] = (c.opciones || []).join(", ");
      }
    });
    setOpcionesTextoMap(mapa);
  };

  const abrirBuilderNuevo = () => {
    const sugerida = obtenerPlantillaSugerida(isMedico);
    setEditandoId(null);
    setVistaPrevia(false);
    setTituloPlantilla(sugerida.titulo);
    setCampos(sugerida.campos);
    sincronizarMapaOpciones(sugerida.campos);
    setModalBuilder(true);
  };

  const abrirBuilderEditar = (plantilla: PlantillaHistoriaRow) => {
    const copiaCampos = (plantilla.campos_json || []).map((c) => ({
      ...c,
      opciones: c.opciones ? [...c.opciones] : undefined,
    }));
    setEditandoId(plantilla.id);
    setVistaPrevia(false);
    setTituloPlantilla(plantilla.titulo || "");
    setCampos(copiaCampos);
    sincronizarMapaOpciones(copiaCampos);
    setModalBuilder(true);
  };

  const cargarSugerencia = () => {
    const sugerida = obtenerPlantillaSugerida(isMedico);
    setTituloPlantilla(sugerida.titulo);
    setCampos(sugerida.campos);
    sincronizarMapaOpciones(sugerida.campos);
  };

  const agregarCampo = (tipo: TipoCampo) => {
    const nuevoId = `campo_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const nuevoCampo: CampoHistoriaDinamica = {
      id: nuevoId,
      tipo,
      etiqueta: "",
      requerido: false,
      ...(tipo === "seleccion" ? { opciones: ["Opción 1", "Opción 2"] } : {}),
    };
    setCampos((prev) => [...prev, nuevoCampo]);
    if (tipo === "seleccion") {
      setOpcionesTextoMap((prev) => ({
        ...prev,
        [nuevoId]: "Opción 1, Opción 2",
      }));
    }
  };

  const actualizarCampo = (
    id: string,
    cambios: Partial<CampoHistoriaDinamica>,
  ) => {
    setCampos((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...cambios } : c)),
    );
  };

  const actualizarOpcionesCampo = (id: string, texto: string) => {
    setOpcionesTextoMap((prev) => ({ ...prev, [id]: texto }));
    const opcionesLimpias = texto
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    actualizarCampo(id, { opciones: opcionesLimpias });
  };

  const moverCampo = (index: number, direccion: -1 | 1) => {
    const destino = index + direccion;
    if (destino < 0 || destino >= campos.length) return;
    setCampos((prev) => {
      const copia = [...prev];
      const temp = copia[index];
      copia[index] = copia[destino];
      copia[destino] = temp;
      return copia;
    });
  };

  const eliminarCampo = (id: string) => {
    setCampos((prev) => prev.filter((c) => c.id !== id));
  };

  const guardarPlantilla = async () => {
    const tituloLimpio = tituloPlantilla.trim();
    if (!tituloLimpio) {
      Alert.alert("Título requerido", "Ingresa un nombre para esta ficha.");
      return;
    }

    if (campos.length === 0) {
      Alert.alert(
        "Sin preguntas",
        "Agrega al menos un campo a tu ficha dinámica.",
      );
      return;
    }

    const camposNormalizados: CampoHistoriaDinamica[] = [];
    for (let i = 0; i < campos.length; i++) {
      const c = campos[i];
      if (!c.etiqueta.trim()) {
        Alert.alert(
          "Pregunta vacía",
          `Completa el texto de la pregunta #${i + 1} antes de guardar.`,
        );
        return;
      }
      if (c.tipo === "seleccion") {
        const ops = (c.opciones || []).filter((o) => o.trim().length > 0);
        if (ops.length < 2) {
          Alert.alert(
            "Opciones insuficientes",
            `La pregunta de selección "${c.etiqueta.trim()}" necesita al menos 2 opciones separadas por comas.`,
          );
          return;
        }
        camposNormalizados.push({
          id: c.id,
          tipo: c.tipo,
          etiqueta: c.etiqueta.trim(),
          requerido: Boolean(c.requerido),
          opciones: ops,
        });
      } else {
        camposNormalizados.push({
          id: c.id,
          tipo: c.tipo,
          etiqueta: c.etiqueta.trim(),
          requerido: Boolean(c.requerido),
        });
      }
    }

    if (!userId) return;

    setGuardando(true);
    try {
      if (editandoId) {
        const { error } = await supabase
          .from("plantillas_historias")
          .update({
            titulo: tituloLimpio,
            campos_json: camposNormalizados,
          })
          .eq("id", editandoId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("plantillas_historias").insert([
          {
            creador_id: userId,
            rol: rolDb,
            titulo: tituloLimpio,
            campos_json: camposNormalizados,
          },
        ]);
        if (error) throw error;
      }

      setModalBuilder(false);
      await cargarTodo();
      Alert.alert(
        "Ficha guardada",
        "Tu formulario pre-consulta ya está listo para tus pacientes.",
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo guardar la plantilla.";
      Alert.alert("Error", msg);
    } finally {
      setGuardando(false);
    }
  };

  const eliminarPlantilla = (item: PlantillaHistoriaRow) => {
    Alert.alert(
      "Eliminar Plantilla",
      `¿Deseas eliminar "${item.titulo}"? Las respuestas ya recibidas se conservarán.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: async () => {
            try {
              const { error } = await supabase
                .from("plantillas_historias")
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

  // --- EXPORTAR RESPUESTA A PDF ---

  const construirParesRespuesta = (
    item: RespuestaHistoriaRow,
  ): { pregunta: string; respuesta: string }[] => {
    const mapaEtiquetas = new Map<string, string>();
    (item.plantilla_campos || []).forEach((c) =>
      mapaEtiquetas.set(c.id, c.etiqueta),
    );

    const respuestasObj = item.respuestas_json || {};
    const usados = new Set<string>();
    const pares: { pregunta: string; respuesta: string }[] = [];

    // Primero respetar el orden original de la plantilla
    (item.plantilla_campos || []).forEach((c) => {
      if (Object.prototype.hasOwnProperty.call(respuestasObj, c.id)) {
        usados.add(c.id);
        pares.push({
          pregunta: c.etiqueta,
          respuesta: formatearValorRespuesta(respuestasObj[c.id]),
        });
      }
    });

    // Luego incluir cualquier clave adicional guardada
    Object.entries(respuestasObj).forEach(([clave, valor]) => {
      if (!usados.has(clave)) {
        pares.push({
          pregunta: mapaEtiquetas.get(clave) || clave.replace(/_/g, " "),
          respuesta: formatearValorRespuesta(valor),
        });
      }
    });

    return pares;
  };

  const exportarRespuestaPdf = async (item: RespuestaHistoriaRow) => {
    setExportandoPdf(true);
    try {
      const pares = construirParesRespuesta(item);
      const bloquesHtml = pares
        .map(
          (p) => `
          <div class="qa">
            <div class="q">${escaparHtml(p.pregunta)}</div>
            <div class="a">${escaparHtml(p.respuesta)}</div>
          </div>
        `,
        )
        .join("");

      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8" />
            <style>
              body { font-family: Helvetica, Arial, sans-serif; color: #0f172a; padding: 26px; font-size: 13px; line-height: 1.5; }
              .header { border-bottom: 3px solid ${accentColor}; padding-bottom: 12px; margin-bottom: 20px; }
              h1 { color: ${accentColor}; font-size: 19px; margin: 0 0 6px 0; }
              .meta { font-size: 12px; color: #475569; }
              .qa { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; margin-bottom: 12px; }
              .q { font-weight: 800; color: #0f172a; margin-bottom: 4px; }
              .a { color: #334155; }
            </style>
          </head>
          <body>
            <div class="header">
              <h1>${escaparHtml(item.plantilla_titulo || "Ficha Pre-Consulta")}</h1>
              <div class="meta">
                <strong>Paciente:</strong> ${escaparHtml(item.paciente_nombre || "Paciente")}<br/>
                ${item.paciente_identificacion ? `<strong>Identificación:</strong> ${escaparHtml(item.paciente_identificacion)}<br/>` : ""}
                <strong>Fecha de envío:</strong> ${escaparHtml(formatearFecha(item.created_at))}
              </div>
            </div>
            ${bloquesHtml || "<p>Sin respuestas registradas.</p>"}
          </body>
        </html>
      `;

      const { uri } = await Print.printToFileAsync({ html });
      const disponible = await Sharing.isAvailableAsync();
      if (disponible) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: `Ficha Pre-Consulta - ${item.paciente_nombre || "Paciente"}`,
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

  const respuestasFiltradas = useMemo(() => {
    const q = busquedaRespuestas.trim().toLowerCase();
    if (!q) return respuestas;
    return respuestas.filter((r) =>
      `${r.paciente_nombre || ""} ${r.plantilla_titulo || ""} ${r.paciente_identificacion || ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [respuestas, busquedaRespuestas]);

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
            <Text style={styles.headerTitle}>Fichas Dinámicas</Text>
            <Text style={styles.headerSub}>Formularios pre-consulta</Text>
          </View>

          <TouchableOpacity
            style={[styles.headerActionBtn, { backgroundColor: accentColor }]}
            onPress={abrirBuilderNuevo}
          >
            <Text style={styles.headerActionText}>+ Nueva</Text>
          </TouchableOpacity>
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
              activeTab === "respuestas" && {
                backgroundColor: softBgColor,
                borderColor: accentColor,
              },
            ]}
            onPress={() => setActiveTab("respuestas")}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "respuestas" && {
                  color: accentColor,
                  fontWeight: "800",
                },
              ]}
            >
              Respuestas ({respuestas.length})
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
                  name="clipboard-outline"
                  size={20}
                  color={accentColor}
                />
                <Text style={styles.infoBannerText}>
                  Tu plantilla más reciente se mostrará automáticamente al final
                  de la reserva online para que recibas la información antes de
                  la consulta.
                </Text>
              </View>
            }
            ListEmptyComponent={
              <View style={styles.emptyCard}>
                <Ionicons name="construct-outline" size={50} color="#cbd5e1" />
                <Text style={styles.emptyTitle}>Sin fichas configuradas</Text>
                <Text style={styles.emptySub}>
                  Crea una ficha pre-consulta con preguntas personalizadas para
                  agilizar tu anamnesis.
                </Text>
                <TouchableOpacity
                  style={[styles.emptyCta, { backgroundColor: accentColor }]}
                  onPress={abrirBuilderNuevo}
                >
                  <Text style={styles.emptyCtaText}>
                    + Crear Ficha Pre-Consulta
                  </Text>
                </TouchableOpacity>
              </View>
            }
            renderItem={({ item, index }) => (
              <TouchableOpacity
                style={styles.card}
                activeOpacity={0.82}
                onPress={() => abrirBuilderEditar(item)}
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
                            styles.badgePill,
                            { backgroundColor: softBgColor },
                          ]}
                        >
                          <Text
                            style={[
                              styles.badgePillText,
                              { color: accentColor },
                            ]}
                          >
                            Activa
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.cardMeta}>
                      {item.campos_json.length} pregunta(s) •{" "}
                      {formatearFecha(item.created_at)}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={styles.trashBtn}
                    onPress={() => eliminarPlantilla(item)}
                  >
                    <Ionicons name="trash-outline" size={17} color="#dc2626" />
                  </TouchableOpacity>
                </View>

                <View style={styles.previewFieldsList}>
                  {item.campos_json.slice(0, 3).map((campo) => (
                    <Text
                      key={campo.id}
                      style={styles.previewFieldLine}
                      numberOfLines={1}
                    >
                      • {campo.etiqueta} ({etiquetaTipoCampo(campo.tipo)})
                    </Text>
                  ))}
                  {item.campos_json.length > 3 ? (
                    <Text style={styles.moreFieldsText}>
                      +{item.campos_json.length - 3} pregunta(s) más...
                    </Text>
                  ) : null}
                </View>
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
                  placeholder="Buscar por paciente o ficha..."
                  placeholderTextColor="#94a3b8"
                  value={busquedaRespuestas}
                  onChangeText={setBusquedaRespuestas}
                />
              </View>
            </View>

            <FlatList
              data={respuestasFiltradas}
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
                  <Ionicons
                    name="mail-open-outline"
                    size={50}
                    color="#cbd5e1"
                  />
                  <Text style={styles.emptyTitle}>
                    Sin respuestas recibidas
                  </Text>
                  <Text style={styles.emptySub}>
                    Cuando tus pacientes completen la ficha al agendar, podrás
                    leerla y exportarla a PDF desde aquí.
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const totalResp = Object.keys(
                  item.respuestas_json || {},
                ).length;
                return (
                  <TouchableOpacity
                    style={styles.card}
                    activeOpacity={0.82}
                    onPress={() => setRespuestaSeleccionada(item)}
                  >
                    <View style={styles.cardTop}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {item.paciente_nombre}
                        </Text>
                        <Text style={styles.cardSub} numberOfLines={1}>
                          {item.plantilla_titulo}
                        </Text>
                        <Text style={styles.cardMeta}>
                          {totalResp} respuesta(s) •{" "}
                          {formatearFecha(item.created_at)}
                        </Text>
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={20}
                        color="#94a3b8"
                      />
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        )}

        {/* MODAL CONSTRUCTOR DE FICHA */}
        <Modal
          visible={modalBuilder}
          animationType="slide"
          transparent
          onRequestClose={() => setModalBuilder(false)}
        >
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.modalSheet}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {editandoId ? "Editar Ficha" : "Nueva Ficha Dinámica"}
                </Text>
                <View style={styles.modalHeaderRight}>
                  <TouchableOpacity
                    style={[
                      styles.previewToggleBtn,
                      vistaPrevia && {
                        backgroundColor: softBgColor,
                        borderColor: accentColor,
                      },
                    ]}
                    onPress={() => setVistaPrevia((prev) => !prev)}
                  >
                    <Ionicons
                      name={vistaPrevia ? "create-outline" : "eye-outline"}
                      size={16}
                      color={vistaPrevia ? accentColor : "#475569"}
                    />
                    <Text
                      style={[
                        styles.previewToggleText,
                        vistaPrevia && { color: accentColor },
                      ]}
                    >
                      {vistaPrevia ? "Editar" : "Previa"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.modalCloseBtn}
                    onPress={() => setModalBuilder(false)}
                  >
                    <Ionicons name="close" size={21} color="#64748b" />
                  </TouchableOpacity>
                </View>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {vistaPrevia ? (
                  <View style={styles.livePreviewBox}>
                    <Text style={styles.livePreviewTitle}>
                      {tituloPlantilla.trim() || "Sin título"}
                    </Text>
                    <Text style={styles.livePreviewSub}>
                      Así verá el paciente tu formulario pre-consulta:
                    </Text>

                    {campos.map((c, idx) => (
                      <View key={c.id} style={styles.liveFieldCard}>
                        <Text style={styles.liveFieldLabel}>
                          {idx + 1}. {c.etiqueta.trim() || "Pregunta sin texto"}
                          {c.requerido ? " *" : ""}
                        </Text>
                        {c.tipo === "texto_corto" && (
                          <View style={styles.fakeInput}>
                            <Text style={styles.fakePlaceholder}>
                              Respuesta corta del paciente...
                            </Text>
                          </View>
                        )}
                        {c.tipo === "parrafo" && (
                          <View style={[styles.fakeInput, { height: 64 }]}>
                            <Text style={styles.fakePlaceholder}>
                              Respuesta detallada del paciente...
                            </Text>
                          </View>
                        )}
                        {c.tipo === "seleccion" && (
                          <View style={styles.fakeOptionsRow}>
                            {(c.opciones || []).map((op, i) => (
                              <View
                                key={`${c.id}_${i}`}
                                style={styles.fakeChip}
                              >
                                <Text style={styles.fakeChipText}>{op}</Text>
                              </View>
                            ))}
                          </View>
                        )}
                        {c.tipo === "casilla" && (
                          <View style={styles.fakeCheckRow}>
                            <Ionicons
                              name="square-outline"
                              size={20}
                              color={accentColor}
                            />
                            <Text style={styles.fakePlaceholder}>Sí</Text>
                          </View>
                        )}
                      </View>
                    ))}
                  </View>
                ) : (
                  <View>
                    <View style={styles.labelWithAction}>
                      <Text style={styles.inputLabel}>
                        Título del Formulario *
                      </Text>
                      <TouchableOpacity onPress={cargarSugerencia}>
                        <Text
                          style={[styles.suggestText, { color: accentColor }]}
                        >
                          Cargar sugerida
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <TextInput
                      style={styles.input}
                      value={tituloPlantilla}
                      onChangeText={setTituloPlantilla}
                      placeholder="Ej. Ficha Pre-Consulta"
                      placeholderTextColor="#94a3b8"
                    />

                    <Text style={styles.inputLabel}>
                      Preguntas ({campos.length})
                    </Text>

                    {campos.map((campo, index) => (
                      <View key={campo.id} style={styles.builderFieldCard}>
                        <View style={styles.builderFieldTop}>
                          <View
                            style={[
                              styles.typeMiniPill,
                              { backgroundColor: softBgColor },
                            ]}
                          >
                            <Text
                              style={[
                                styles.typeMiniPillText,
                                { color: accentColor },
                              ]}
                            >
                              #{index + 1} • {etiquetaTipoCampo(campo.tipo)}
                            </Text>
                          </View>

                          <View style={styles.fieldOrderBtns}>
                            <TouchableOpacity
                              style={styles.miniIconBtn}
                              onPress={() => moverCampo(index, -1)}
                              disabled={index === 0}
                            >
                              <Ionicons
                                name="chevron-up"
                                size={16}
                                color={index === 0 ? "#cbd5e1" : "#334155"}
                              />
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.miniIconBtn}
                              onPress={() => moverCampo(index, 1)}
                              disabled={index === campos.length - 1}
                            >
                              <Ionicons
                                name="chevron-down"
                                size={16}
                                color={
                                  index === campos.length - 1
                                    ? "#cbd5e1"
                                    : "#334155"
                                }
                              />
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[
                                styles.miniIconBtn,
                                { backgroundColor: "#fef2f2" },
                              ]}
                              onPress={() => eliminarCampo(campo.id)}
                            >
                              <Ionicons
                                name="trash-outline"
                                size={15}
                                color="#dc2626"
                              />
                            </TouchableOpacity>
                          </View>
                        </View>

                        <TextInput
                          style={styles.builderInput}
                          value={campo.etiqueta}
                          onChangeText={(t) =>
                            actualizarCampo(campo.id, { etiqueta: t })
                          }
                          placeholder="Escribe la pregunta para el paciente..."
                          placeholderTextColor="#94a3b8"
                        />

                        {campo.tipo === "seleccion" ? (
                          <View style={{ marginBottom: 8 }}>
                            <Text style={styles.miniLabel}>
                              Opciones (separadas por coma)
                            </Text>
                            <TextInput
                              style={styles.builderInput}
                              value={
                                opcionesTextoMap[campo.id] ??
                                (campo.opciones || []).join(", ")
                              }
                              onChangeText={(t) =>
                                actualizarOpcionesCampo(campo.id, t)
                              }
                              placeholder="Opción 1, Opción 2, Opción 3"
                              placeholderTextColor="#94a3b8"
                            />
                          </View>
                        ) : null}

                        <View style={styles.reqSwitchRow}>
                          <Text style={styles.reqSwitchLabel}>
                            Campo obligatorio
                          </Text>
                          <Switch
                            value={campo.requerido}
                            onValueChange={(val) =>
                              actualizarCampo(campo.id, { requerido: val })
                            }
                            trackColor={{ false: "#cbd5e1", true: accentColor }}
                            thumbColor="#ffffff"
                          />
                        </View>
                      </View>
                    ))}

                    {/* BOTONES PARA AGREGAR NUEVOS CAMPOS */}
                    <Text style={[styles.inputLabel, { marginTop: 6 }]}>
                      Agregar Campo
                    </Text>
                    <View style={styles.addFieldGrid}>
                      {TIPOS_CAMPO.map((t) => (
                        <TouchableOpacity
                          key={t.key}
                          style={styles.addFieldChip}
                          onPress={() => agregarCampo(t.key)}
                        >
                          <Ionicons
                            name={t.icon}
                            size={16}
                            color={accentColor}
                          />
                          <Text style={styles.addFieldChipText}>{t.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}

                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    { backgroundColor: accentColor },
                    guardando && { opacity: 0.65 },
                  ]}
                  onPress={guardarPlantilla}
                  disabled={guardando}
                >
                  {guardando ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitBtnText}>
                      {editandoId ? "Guardar Cambios" : "Publicar Ficha"}
                    </Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </KeyboardAvoidingView>
          </View>
        </Modal>

        {/* MODAL DETALLE DE RESPUESTA */}
        <Modal
          visible={!!respuestaSeleccionada}
          animationType="slide"
          transparent
          onRequestClose={() => setRespuestaSeleccionada(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Ficha Completada</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setRespuestaSeleccionada(null)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              {respuestaSeleccionada ? (
                <ScrollView showsVerticalScrollIndicator={false}>
                  <Text style={styles.detailTitle}>
                    {respuestaSeleccionada.paciente_nombre}
                  </Text>
                  <Text style={styles.detailMeta}>
                    {respuestaSeleccionada.plantilla_titulo} •{" "}
                    {formatearFecha(respuestaSeleccionada.created_at)}
                  </Text>

                  {construirParesRespuesta(respuestaSeleccionada).map(
                    (par, i) => (
                      <View key={`qa_${i}`} style={styles.qaCard}>
                        <Text style={styles.qaQuestion}>{par.pregunta}</Text>
                        <Text style={styles.qaAnswer}>{par.respuesta}</Text>
                      </View>
                    ),
                  )}

                  <TouchableOpacity
                    style={[
                      styles.submitBtn,
                      { backgroundColor: accentColor, marginTop: 6 },
                      exportandoPdf && { opacity: 0.65 },
                    ]}
                    onPress={() => exportarRespuestaPdf(respuestaSeleccionada)}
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
  cardMeta: { fontSize: 11, color: "#94a3b8", marginTop: 3, fontWeight: "600" },
  badgePill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgePillText: {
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
  previewFieldsList: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    gap: 4,
  },
  previewFieldLine: { fontSize: 12.5, color: "#475569" },
  moreFieldsText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#94a3b8",
    marginTop: 2,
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
    padding: 22,
    maxHeight: "92%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalHeaderRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  modalTitle: { fontSize: 19, fontWeight: "900", color: "#0f172a" },
  previewToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  previewToggleText: { fontSize: 12, fontWeight: "800", color: "#475569" },
  modalCloseBtn: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
  },
  labelWithAction: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#475569",
    textTransform: "uppercase",
    marginBottom: 6,
  },
  suggestText: { fontSize: 12, fontWeight: "800" },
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
  builderFieldCard: {
    backgroundColor: "#f8fafc",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 12,
  },
  builderFieldTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  typeMiniPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  typeMiniPillText: { fontSize: 11, fontWeight: "800" },
  fieldOrderBtns: { flexDirection: "row", gap: 6 },
  miniIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    justifyContent: "center",
    alignItems: "center",
  },
  builderInput: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#0f172a",
    marginBottom: 8,
  },
  miniLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
    marginBottom: 4,
  },
  reqSwitchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  reqSwitchLabel: { fontSize: 12.5, fontWeight: "700", color: "#475569" },
  addFieldGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 18,
  },
  addFieldChip: {
    width: "48%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#cbd5e1",
  },
  addFieldChipText: { fontSize: 13, fontWeight: "800", color: "#334155" },
  livePreviewBox: { marginBottom: 16 },
  livePreviewTitle: { fontSize: 19, fontWeight: "900", color: "#0f172a" },
  livePreviewSub: {
    fontSize: 12.5,
    color: "#64748b",
    marginTop: 3,
    marginBottom: 14,
  },
  liveFieldCard: {
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 10,
  },
  liveFieldLabel: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 8,
  },
  fakeInput: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    padding: 10,
  },
  fakePlaceholder: { fontSize: 13, color: "#94a3b8" },
  fakeOptionsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  fakeChip: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  fakeChipText: { fontSize: 12, fontWeight: "700", color: "#334155" },
  fakeCheckRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  submitBtn: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  submitBtnText: { color: "#ffffff", fontSize: 15, fontWeight: "900" },
  btnIconRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  detailTitle: { fontSize: 19, fontWeight: "900", color: "#0f172a" },
  detailMeta: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#64748b",
    marginTop: 3,
    marginBottom: 16,
  },
  qaCard: {
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 10,
  },
  qaQuestion: {
    fontSize: 13,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 4,
  },
  qaAnswer: { fontSize: 14, color: "#334155", lineHeight: 20 },
});
