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
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Ionicons } from "@expo/vector-icons";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import SelectorCIE10 from "../components/SelectorCIE10";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";
type TabHistoria = "historia" | "evoluciones";

interface Paciente {
  id: string;
  nombres?: string | null;
  apellidos?: string | null;
  nombre_completo?: string | null;
  identificacion?: string | null;
  fecha_nacimiento?: string | null;
  tenant_id?: string | null;
}

interface FormulariosMspData {
  presion_arterial?: string;
  frecuencia_cardiaca?: string;
  temperatura?: string;
  peso?: string;
  talla?: string;
  saturacion_o2?: string;
  examen_fisico?: string;
  diagnostico_cie10?: string;
}

interface EvolucionHcu {
  id: string;
  historia_clinica_id?: string | null;
  numero_sesion?: number | null;
  fecha: string;
  hora: string;
  modalidad?: string | null;
  motivo_sesion?: string | null;
  sintomas_relevantes?: string | null;
  intervencion_tecnicas?: string | null;
  respuesta_paciente?: string | null;
  tareas_recomendaciones?: string | null;
  proxima_sesion?: string | null;
}

interface HistoriaClinicaScreenProps {
  route: {
    params?: {
      paciente?: Paciente | null;
      session?: Session | null;
      userRole?: RolUsuario | null;
    };
  };
  navigation: {
    goBack: () => void;
  };
}

function obtenerFechaLocalYYYYMMDD(): string {
  const ahora = new Date();
  const anio = ahora.getFullYear();
  const mes = String(ahora.getMonth() + 1).padStart(2, "0");
  const dia = String(ahora.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function obtenerHoraLocalHHMMSS(): string {
  const ahora = new Date();
  const hh = String(ahora.getHours()).padStart(2, "0");
  const mm = String(ahora.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}:00`;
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

export default function HistoriaClinicaScreen({
  route,
  navigation,
}: HistoriaClinicaScreenProps) {
  const paciente = route.params?.paciente ?? null;
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";

  const isMedico = userRole === "medico";
  const roleColumn: "medico_id" | "psicologo_id" = isMedico
    ? "medico_id"
    : "psicologo_id";
  const accentColor = isMedico ? "#0d9488" : "#4f46e5";
  const softBgColor = isMedico ? "#ccfbf1" : "#e0e7ff";

  const [sessionActiva, setSessionActiva] = useState<Session | null>(
    sessionParam,
  );
  const [activeTab, setActiveTab] = useState<TabHistoria>("historia");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exportandoPdf, setExportandoPdf] = useState(false);

  const [historiaId, setHistoriaId] = useState<string | null>(null);
  const [anamnesisId, setAnamnesisId] = useState<string | null>(null);

  // Campos clínicos compartidos
  const [motivo, setMotivo] = useState("");
  const [historiaPersonal, setHistoriaPersonal] = useState("");
  const [familiares, setFamiliares] = useState("");
  const [medicos, setMedicos] = useState("");
  const [evaluacion, setEvaluacion] = useState("");
  const [planTratamiento, setPlanTratamiento] = useState("");

  // Campos HCU 002 (MSP) para médicos + diagnóstico CIE-10 compartido
  const [msp, setMsp] = useState<FormulariosMspData>({
    presion_arterial: "",
    frecuencia_cardiaca: "",
    temperatura: "",
    peso: "",
    talla: "",
    saturacion_o2: "",
    examen_fisico: "",
    diagnostico_cie10: "",
  });

  // Evoluciones HCU
  const [evoluciones, setEvoluciones] = useState<EvolucionHcu[]>([]);
  const [modalEvolucion, setModalEvolucion] = useState(false);
  const [guardandoEvolucion, setGuardandoEvolucion] = useState(false);
  const [nuevaEvolucion, setNuevaEvolucion] = useState({
    modalidad: "Presencial",
    motivo_sesion: "",
    sintomas_relevantes: "",
    intervencion_tecnicas: "",
    respuesta_paciente: "",
    tareas_recomendaciones: "",
    proxima_sesion: "",
  });

  const nombrePaciente = paciente
    ? `${paciente.nombres || ""} ${paciente.apellidos || ""}`.trim() ||
      paciente.nombre_completo ||
      "Paciente"
    : "Paciente";

  const cargarHistoriaCompleta = useCallback(async () => {
    if (!paciente?.id) {
      setLoading(false);
      return;
    }

    try {
      let currentSession = sessionParam;
      if (!currentSession?.user?.id) {
        const { data } = await supabase.auth.getSession();
        currentSession = data.session;
      }

      if (!currentSession?.user?.id) {
        setLoading(false);
        return;
      }

      setSessionActiva(currentSession);
      const userId = currentSession.user.id;

      const [resHistoria, resAnamnesis] = await Promise.all([
        supabase
          .from("historias_clinicas")
          .select("*")
          .eq("paciente_id", paciente.id)
          .eq(roleColumn, userId)
          .order("creado_en", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("anamnesis")
          .select("*")
          .eq("paciente_id", paciente.id)
          .eq(roleColumn, userId)
          .order("creado_en", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      const hData = resHistoria.data;
      const aData = resAnamnesis.data;

      if (aData?.id) {
        setAnamnesisId(aData.id);
      }

      if (hData) {
        setHistoriaId(hData.id);
        setMotivo(hData.motivo_consulta || aData?.motivo_consulta || "");
        setHistoriaPersonal(
          hData.antecedentes_personales || aData?.historia_personal || "",
        );
        setFamiliares(
          hData.antecedentes_familiares || aData?.antecedentes_familiares || "",
        );
        setMedicos(hData.antecedentes || aData?.antecedentes_medicos || "");
        setEvaluacion(hData.evaluacion || "");
        setPlanTratamiento(hData.plan_tratamiento || "");

        if (
          hData.formularios_msp &&
          typeof hData.formularios_msp === "object"
        ) {
          const parsedMsp = hData.formularios_msp as FormulariosMspData;
          setMsp({
            presion_arterial: parsedMsp.presion_arterial || "",
            frecuencia_cardiaca: parsedMsp.frecuencia_cardiaca || "",
            temperatura: parsedMsp.temperatura || "",
            peso: parsedMsp.peso || "",
            talla: parsedMsp.talla || "",
            saturacion_o2: parsedMsp.saturacion_o2 || "",
            examen_fisico: parsedMsp.examen_fisico || "",
            diagnostico_cie10: parsedMsp.diagnostico_cie10 || "",
          });
        }

        const { data: evoData } = await supabase
          .from("hcu_evoluciones")
          .select("*")
          .eq("historia_clinica_id", hData.id)
          .order("fecha", { ascending: false })
          .order("hora", { ascending: false });

        if (evoData) {
          setEvoluciones(evoData as EvolucionHcu[]);
        }
      } else if (aData) {
        setMotivo(aData.motivo_consulta || "");
        setHistoriaPersonal(aData.historia_personal || "");
        setFamiliares(aData.antecedentes_familiares || "");
        setMedicos(aData.antecedentes_medicos || "");
      }
    } catch (error) {
      console.error("Error cargando historia clínica:", error);
    } finally {
      setLoading(false);
    }
  }, [paciente?.id, sessionParam, roleColumn]);

  useEffect(() => {
    cargarHistoriaCompleta();
  }, [cargarHistoriaCompleta]);

  const guardarHistoriaClinica = async (): Promise<string | null> => {
    if (!paciente?.id || !sessionActiva?.user?.id) {
      Alert.alert("Error", "No se pudo identificar al paciente o la sesión.");
      return null;
    }

    setSaving(true);
    try {
      const userId = sessionActiva.user.id;
      let tenantIdDestino = paciente.tenant_id ?? null;

      if (!tenantIdDestino) {
        const { data: tu } = await supabase
          .from("tenant_users")
          .select("tenant_id")
          .eq("usuario_id", userId)
          .maybeSingle();
        tenantIdDestino = tu?.tenant_id ?? null;
      }

      const formulariosMspGuardar = isMedico
        ? msp
        : msp.diagnostico_cie10?.trim()
          ? { diagnostico_cie10: msp.diagnostico_cie10.trim() }
          : null;

      const payloadHistoria = {
        paciente_id: paciente.id,
        [roleColumn]: userId,
        tenant_id: tenantIdDestino,
        motivo_consulta: motivo.trim() || null,
        antecedentes_personales: historiaPersonal.trim() || null,
        antecedentes_familiares: familiares.trim() || null,
        antecedentes: medicos.trim() || null,
        evaluacion: evaluacion.trim() || null,
        plan_tratamiento: planTratamiento.trim() || null,
        formularios_msp: formulariosMspGuardar,
        actualizado_en: new Date().toISOString(),
      };

      let idGuardado = historiaId;

      if (historiaId) {
        const { error: errUpd } = await supabase
          .from("historias_clinicas")
          .update(payloadHistoria)
          .eq("id", historiaId);
        if (errUpd) throw errUpd;
      } else {
        const { data: nuevaHcu, error: errIns } = await supabase
          .from("historias_clinicas")
          .insert([payloadHistoria])
          .select("id")
          .single();
        if (errIns) throw errIns;
        idGuardado = nuevaHcu.id;
        setHistoriaId(idGuardado);
      }

      // Sincronizar también tabla anamnesis para retrocompatibilidad
      const payloadAnamnesis = {
        paciente_id: paciente.id,
        [roleColumn]: userId,
        motivo_consulta: motivo.trim() || null,
        historia_personal: historiaPersonal.trim() || null,
        antecedentes_familiares: familiares.trim() || null,
        antecedentes_medicos: medicos.trim() || null,
      };

      if (anamnesisId) {
        await supabase
          .from("anamnesis")
          .update(payloadAnamnesis)
          .eq("id", anamnesisId);
      } else {
        const { data: nuevaAnam } = await supabase
          .from("anamnesis")
          .insert([payloadAnamnesis])
          .select("id")
          .maybeSingle();
        if (nuevaAnam?.id) setAnamnesisId(nuevaAnam.id);
      }

      return idGuardado;
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo guardar la historia clínica.";
      Alert.alert("Error al guardar", msg);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleGuardarBoton = async () => {
    const id = await guardarHistoriaClinica();
    if (id) {
      Alert.alert(
        "Guardado",
        "La historia clínica se actualizó correctamente.",
      );
    }
  };

  const registrarEvolucion = async () => {
    if (
      !nuevaEvolucion.motivo_sesion.trim() &&
      !nuevaEvolucion.intervencion_tecnicas.trim()
    ) {
      Alert.alert(
        "Campos requeridos",
        "Describe al menos el motivo de la sesión o la intervención realizada.",
      );
      return;
    }

    if (!sessionActiva?.user?.id) return;

    setGuardandoEvolucion(true);
    try {
      let idHistoriaDestino = historiaId;
      if (!idHistoriaDestino) {
        idHistoriaDestino = await guardarHistoriaClinica();
        if (!idHistoriaDestino) {
          setGuardandoEvolucion(false);
          return;
        }
      }

      const numeroSesion = evoluciones.length + 1;

      const { error } = await supabase.from("hcu_evoluciones").insert([
        {
          historia_clinica_id: idHistoriaDestino,
          [roleColumn]: sessionActiva.user.id,
          numero_sesion: numeroSesion,
          fecha: obtenerFechaLocalYYYYMMDD(),
          hora: obtenerHoraLocalHHMMSS(),
          modalidad: nuevaEvolucion.modalidad,
          motivo_sesion: nuevaEvolucion.motivo_sesion.trim() || null,
          sintomas_relevantes:
            nuevaEvolucion.sintomas_relevantes.trim() || null,
          intervencion_tecnicas:
            nuevaEvolucion.intervencion_tecnicas.trim() || null,
          respuesta_paciente: nuevaEvolucion.respuesta_paciente.trim() || null,
          tareas_recomendaciones:
            nuevaEvolucion.tareas_recomendaciones.trim() || null,
          proxima_sesion: nuevaEvolucion.proxima_sesion.trim() || null,
        },
      ]);

      if (error) throw error;

      setNuevaEvolucion({
        modalidad: "Presencial",
        motivo_sesion: "",
        sintomas_relevantes: "",
        intervencion_tecnicas: "",
        respuesta_paciente: "",
        tareas_recomendaciones: "",
        proxima_sesion: "",
      });
      setModalEvolucion(false);
      await cargarHistoriaCompleta();
      Alert.alert(
        "Evolución registrada",
        `Se guardó la sesión #${numeroSesion} en el historial.`,
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo guardar la evolución.";
      Alert.alert("Error", msg);
    } finally {
      setGuardandoEvolucion(false);
    }
  };

  const exportarHistoriaPdf = async () => {
    setExportandoPdf(true);
    try {
      const seccionMspHtml = isMedico
        ? `
        <h3>Signos Vitales y Exploración (HCU 002)</h3>
        <p><strong>PA:</strong> ${escaparHtml(msp.presion_arterial || "—")} |
           <strong>FC:</strong> ${escaparHtml(msp.frecuencia_cardiaca || "—")} |
           <strong>Temp:</strong> ${escaparHtml(msp.temperatura || "—")} |
           <strong>Peso:</strong> ${escaparHtml(msp.peso || "—")} |
           <strong>Talla:</strong> ${escaparHtml(msp.talla || "—")} |
           <strong>SpO2:</strong> ${escaparHtml(msp.saturacion_o2 || "—")}</p>
        <p><strong>Examen Físico:</strong><br/>${escaparHtml(msp.examen_fisico || "Sin registro")}</p>
        <p><strong>Diagnóstico CIE-10:</strong> ${escaparHtml(msp.diagnostico_cie10 || "Sin registro")}</p>
      `
        : "";

      const cie10PsicoHtml =
        !isMedico && msp.diagnostico_cie10?.trim()
          ? `<p><strong>Diagnóstico Principal (CIE-10):</strong> ${escaparHtml(msp.diagnostico_cie10.trim())}</p>`
          : "";

      const evolucionesHtml =
        evoluciones.length > 0
          ? `
        <h3>Evoluciones Clínicas (${evoluciones.length})</h3>
        ${evoluciones
          .map(
            (ev) => `
          <div style="border:1px solid #e2e8f0; border-radius:8px; padding:10px; margin-bottom:10px;">
            <p style="margin:0 0 6px 0;"><strong>Sesión #${ev.numero_sesion ?? "—"}</strong> • ${escaparHtml(ev.fecha)} ${(ev.hora || "").slice(0, 5)} (${escaparHtml(ev.modalidad || "Presencial")})</p>
            ${ev.motivo_sesion ? `<p style="margin:3px 0;"><strong>Motivo:</strong> ${escaparHtml(ev.motivo_sesion)}</p>` : ""}
            ${ev.sintomas_relevantes ? `<p style="margin:3px 0;"><strong>Síntomas:</strong> ${escaparHtml(ev.sintomas_relevantes)}</p>` : ""}
            ${ev.intervencion_tecnicas ? `<p style="margin:3px 0;"><strong>Intervención:</strong> ${escaparHtml(ev.intervencion_tecnicas)}</p>` : ""}
            ${ev.tareas_recomendaciones ? `<p style="margin:3px 0;"><strong>Indicaciones:</strong> ${escaparHtml(ev.tareas_recomendaciones)}</p>` : ""}
          </div>`,
          )
          .join("")}
      `
          : "";

      const html = `
        <html>
          <head>
            <meta charset="utf-8" />
            <style>
              body { font-family: Helvetica, Arial, sans-serif; color: #0f172a; padding: 24px; font-size: 13px; line-height: 1.5; }
              h1 { color: ${accentColor}; margin-bottom: 4px; font-size: 20px; }
              h3 { color: ${accentColor}; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-top: 18px; }
              .meta { color: #475569; margin-bottom: 18px; font-size: 12px; }
            </style>
          </head>
          <body>
            <h1>${isMedico ? "Historia Clínica Única (HCU 002)" : "Historia Clínica Psicológica"}</h1>
            <div class="meta">
              <strong>Paciente:</strong> ${escaparHtml(nombrePaciente)}<br/>
              <strong>Identificación:</strong> ${escaparHtml(paciente?.identificacion || "No registrada")}<br/>
              <strong>Fecha de emisión:</strong> ${obtenerFechaLocalYYYYMMDD()}
            </div>
            <h3>Anamnesis</h3>
            <p><strong>Motivo de Consulta:</strong><br/>${escaparHtml(motivo || "Sin registro")}</p>
            <p><strong>Antecedentes Personales / Historia:</strong><br/>${escaparHtml(historiaPersonal || "Sin registro")}</p>
            <p><strong>Antecedentes Familiares:</strong><br/>${escaparHtml(familiares || "Sin registro")}</p>
            <p><strong>Antecedentes Médicos / Alergias:</strong><br/>${escaparHtml(medicos || "Sin registro")}</p>
            ${seccionMspHtml}
            <h3>Valoración y Plan</h3>
            ${cie10PsicoHtml}
            <p><strong>Evaluación Clínica:</strong><br/>${escaparHtml(evaluacion || "Sin registro")}</p>
            <p><strong>Plan de Tratamiento:</strong><br/>${escaparHtml(planTratamiento || "Sin registro")}</p>
            ${evolucionesHtml}
          </body>
        </html>
      `;

      const { uri } = await Print.printToFileAsync({ html });
      const disponible = await Sharing.isAvailableAsync();
      if (disponible) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: `Historia Clínica - ${nombrePaciente}`,
        });
      } else {
        Alert.alert("PDF generado", `Archivo guardado en: ${uri}`);
      }
    } catch (err: unknown) {
      Alert.alert(
        "Error al exportar",
        err instanceof Error ? err.message : "No se pudo generar el PDF.",
      );
    } finally {
      setExportandoPdf(false);
    }
  };

  if (loading) {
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
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.container}
      >
        {/* HEADER */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.closeBtn}
          >
            <Ionicons name="close" size={26} color="#0f172a" />
          </TouchableOpacity>

          <View style={styles.headerTitleContainer}>
            <Text style={styles.headerTitle}>
              {isMedico ? "Historia HCU 002" : "Historia Clínica"}
            </Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {nombrePaciente}
            </Text>
          </View>

          <View style={styles.headerRightActions}>
            <TouchableOpacity
              onPress={exportarHistoriaPdf}
              disabled={exportandoPdf}
              style={styles.pdfBtn}
            >
              {exportandoPdf ? (
                <ActivityIndicator size="small" color={accentColor} />
              ) : (
                <Ionicons name="share-outline" size={20} color={accentColor} />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleGuardarBoton}
              disabled={saving}
              style={[styles.saveBtn, { backgroundColor: softBgColor }]}
            >
              {saving ? (
                <ActivityIndicator size="small" color={accentColor} />
              ) : (
                <Text style={[styles.saveText, { color: accentColor }]}>
                  Guardar
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* TABS: ANAMNESIS-HCU / EVOLUCIONES */}
        <View style={styles.tabsRow}>
          <TouchableOpacity
            style={[
              styles.tabBtn,
              activeTab === "historia" && {
                backgroundColor: softBgColor,
                borderColor: accentColor,
              },
            ]}
            onPress={() => setActiveTab("historia")}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "historia" && {
                  color: accentColor,
                  fontWeight: "800",
                },
              ]}
            >
              {isMedico ? "Anamnesis & HCU" : "Anamnesis & Plan"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabBtn,
              activeTab === "evoluciones" && {
                backgroundColor: softBgColor,
                borderColor: accentColor,
              },
            ]}
            onPress={() => setActiveTab("evoluciones")}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "evoluciones" && {
                  color: accentColor,
                  fontWeight: "800",
                },
              ]}
            >
              Evoluciones ({evoluciones.length})
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === "historia" ? (
          <ScrollView
            contentContainerStyle={styles.formContainer}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Motivo de Consulta</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={motivo}
                onChangeText={setMotivo}
                multiline
                placeholder="¿Por qué acude el paciente?"
                placeholderTextColor="#94a3b8"
                textAlignVertical="top"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>
                {isMedico ? "Antecedentes Personales" : "Historia Personal"}
              </Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={historiaPersonal}
                onChangeText={setHistoriaPersonal}
                multiline
                placeholder="Desarrollo, hábitos, antecedentes relevantes..."
                placeholderTextColor="#94a3b8"
                textAlignVertical="top"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Antecedentes Familiares</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={familiares}
                onChangeText={setFamiliares}
                multiline
                placeholder={
                  isMedico
                    ? "Hipertensión, diabetes, cardiopatías, cáncer..."
                    : "Dinámica familiar, historial psiquiátrico familiar..."
                }
                placeholderTextColor="#94a3b8"
                textAlignVertical="top"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Antecedentes Médicos y Alergias</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={medicos}
                onChangeText={setMedicos}
                multiline
                placeholder="Enfermedades previas, cirugías, alergias, medicación actual..."
                placeholderTextColor="#94a3b8"
                textAlignVertical="top"
              />
            </View>

            {/* BLOQUE HCU 002 EXCLUSIVO PARA MÉDICOS */}
            {isMedico && (
              <View style={styles.mspCard}>
                <Text style={[styles.mspTitle, { color: accentColor }]}>
                  Signos Vitales y Examen Físico (MSP HCU 002)
                </Text>

                <View style={styles.vitalsGrid}>
                  <View style={styles.vitalItem}>
                    <Text style={styles.vitalLabel}>P. Arterial</Text>
                    <TextInput
                      style={styles.vitalInput}
                      value={msp.presion_arterial}
                      onChangeText={(t) =>
                        setMsp((p) => ({ ...p, presion_arterial: t }))
                      }
                      placeholder="120/80"
                      placeholderTextColor="#94a3b8"
                    />
                  </View>
                  <View style={styles.vitalItem}>
                    <Text style={styles.vitalLabel}>F. Cardíaca</Text>
                    <TextInput
                      style={styles.vitalInput}
                      value={msp.frecuencia_cardiaca}
                      onChangeText={(t) =>
                        setMsp((p) => ({ ...p, frecuencia_cardiaca: t }))
                      }
                      placeholder="72 lpm"
                      placeholderTextColor="#94a3b8"
                    />
                  </View>
                  <View style={styles.vitalItem}>
                    <Text style={styles.vitalLabel}>Temp (°C)</Text>
                    <TextInput
                      style={styles.vitalInput}
                      value={msp.temperatura}
                      onChangeText={(t) =>
                        setMsp((p) => ({ ...p, temperatura: t }))
                      }
                      placeholder="36.5"
                      placeholderTextColor="#94a3b8"
                    />
                  </View>
                  <View style={styles.vitalItem}>
                    <Text style={styles.vitalLabel}>Peso (kg)</Text>
                    <TextInput
                      style={styles.vitalInput}
                      value={msp.peso}
                      onChangeText={(t) => setMsp((p) => ({ ...p, peso: t }))}
                      placeholder="70"
                      placeholderTextColor="#94a3b8"
                    />
                  </View>
                  <View style={styles.vitalItem}>
                    <Text style={styles.vitalLabel}>Talla (cm)</Text>
                    <TextInput
                      style={styles.vitalInput}
                      value={msp.talla}
                      onChangeText={(t) => setMsp((p) => ({ ...p, talla: t }))}
                      placeholder="170"
                      placeholderTextColor="#94a3b8"
                    />
                  </View>
                  <View style={styles.vitalItem}>
                    <Text style={styles.vitalLabel}>SpO2 (%)</Text>
                    <TextInput
                      style={styles.vitalInput}
                      value={msp.saturacion_o2}
                      onChangeText={(t) =>
                        setMsp((p) => ({ ...p, saturacion_o2: t }))
                      }
                      placeholder="98%"
                      placeholderTextColor="#94a3b8"
                    />
                  </View>
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Examen Físico Regional</Text>
                  <TextInput
                    style={[styles.input, styles.textAreaSmall]}
                    value={msp.examen_fisico}
                    onChangeText={(t) =>
                      setMsp((p) => ({ ...p, examen_fisico: t }))
                    }
                    multiline
                    placeholder="Hallazgos de exploración física..."
                    placeholderTextColor="#94a3b8"
                    textAlignVertical="top"
                  />
                </View>

                <SelectorCIE10
                  label="Diagnóstico (Código CIE-10)"
                  value={msp.diagnostico_cie10 || ""}
                  onChangeText={(t) =>
                    setMsp((p) => ({ ...p, diagnostico_cie10: t }))
                  }
                  placeholder="Ej. J00 - Rinofaringitis aguda"
                  accentColor={accentColor}
                  isMedico
                />
              </View>
            )}

            {!isMedico && (
              <SelectorCIE10
                label="Diagnóstico Principal (CIE-10)"
                value={msp.diagnostico_cie10 || ""}
                onChangeText={(t) =>
                  setMsp((p) => ({ ...p, diagnostico_cie10: t }))
                }
                placeholder="Ej. F41.1 - Trastorno de ansiedad generalizada"
                accentColor={accentColor}
                isMedico={false}
              />
            )}

            <View style={styles.inputGroup}>
              <Text style={styles.label}>
                {isMedico
                  ? "Evaluación e Impresión Clínica"
                  : "Evaluación Psicológica / Diagnóstico"}
              </Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={evaluacion}
                onChangeText={setEvaluacion}
                multiline
                placeholder="Resumen clínico, hipótesis diagnóstica o hallazgos..."
                placeholderTextColor="#94a3b8"
                textAlignVertical="top"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>
                {isMedico
                  ? "Plan Terapéutico / Prescripción"
                  : "Plan de Tratamiento"}
              </Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={planTratamiento}
                onChangeText={setPlanTratamiento}
                multiline
                placeholder="Objetivos, medicamentos, indicaciones o controles..."
                placeholderTextColor="#94a3b8"
                textAlignVertical="top"
              />
            </View>
          </ScrollView>
        ) : (
          <ScrollView
            contentContainerStyle={styles.formContainer}
            showsVerticalScrollIndicator={false}
          >
            <TouchableOpacity
              style={[styles.newEvoBtn, { backgroundColor: accentColor }]}
              onPress={() => setModalEvolucion(true)}
              activeOpacity={0.85}
            >
              <Ionicons name="add-circle-outline" size={20} color="#ffffff" />
              <Text style={styles.newEvoBtnText}>
                Registrar Nueva Evolución
              </Text>
            </TouchableOpacity>

            {evoluciones.length === 0 ? (
              <View style={styles.emptyEvoBox}>
                <Ionicons name="clipboard-outline" size={48} color="#cbd5e1" />
                <Text style={styles.emptyEvoText}>
                  Aún no hay evoluciones registradas en esta historia clínica.
                </Text>
              </View>
            ) : (
              evoluciones.map((ev) => (
                <View key={ev.id} style={styles.evoCard}>
                  <View style={styles.evoHeader}>
                    <Text style={[styles.evoSession, { color: accentColor }]}>
                      Sesión #{ev.numero_sesion ?? "—"}
                    </Text>
                    <Text style={styles.evoDate}>
                      {ev.fecha} • {(ev.hora || "").slice(0, 5)} (
                      {ev.modalidad || "Presencial"})
                    </Text>
                  </View>

                  {ev.motivo_sesion ? (
                    <Text style={styles.evoLine}>
                      <Text style={styles.evoLabel}>Motivo: </Text>
                      {ev.motivo_sesion}
                    </Text>
                  ) : null}
                  {ev.sintomas_relevantes ? (
                    <Text style={styles.evoLine}>
                      <Text style={styles.evoLabel}>Síntomas: </Text>
                      {ev.sintomas_relevantes}
                    </Text>
                  ) : null}
                  {ev.intervencion_tecnicas ? (
                    <Text style={styles.evoLine}>
                      <Text style={styles.evoLabel}>Intervención: </Text>
                      {ev.intervencion_tecnicas}
                    </Text>
                  ) : null}
                  {ev.respuesta_paciente ? (
                    <Text style={styles.evoLine}>
                      <Text style={styles.evoLabel}>Respuesta: </Text>
                      {ev.respuesta_paciente}
                    </Text>
                  ) : null}
                  {ev.tareas_recomendaciones ? (
                    <Text style={styles.evoLine}>
                      <Text style={styles.evoLabel}>Indicaciones: </Text>
                      {ev.tareas_recomendaciones}
                    </Text>
                  ) : null}
                  {ev.proxima_sesion ? (
                    <Text style={styles.evoLine}>
                      <Text style={styles.evoLabel}>Próxima sesión: </Text>
                      {ev.proxima_sesion}
                    </Text>
                  ) : null}
                </View>
              ))
            )}
          </ScrollView>
        )}

        {/* MODAL NUEVA EVOLUCIÓN */}
        <Modal
          visible={modalEvolucion}
          animationType="slide"
          transparent
          onRequestClose={() => setModalEvolucion(false)}
        >
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.modalSheet}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Nueva Evolución HCU</Text>
                <TouchableOpacity
                  onPress={() => setModalEvolucion(false)}
                  style={styles.modalCloseBtn}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.modalidadRow}>
                  {["Presencial", "Virtual"].map((mod) => {
                    const activo = nuevaEvolucion.modalidad === mod;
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
                        onPress={() =>
                          setNuevaEvolucion((p) => ({ ...p, modalidad: mod }))
                        }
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

                <Text style={styles.label}>Motivo de la Sesión *</Text>
                <TextInput
                  style={[styles.input, styles.textAreaSmall]}
                  value={nuevaEvolucion.motivo_sesion}
                  onChangeText={(t) =>
                    setNuevaEvolucion((p) => ({ ...p, motivo_sesion: t }))
                  }
                  multiline
                  placeholder="Objetivo principal de esta consulta..."
                  placeholderTextColor="#94a3b8"
                  textAlignVertical="top"
                />

                <Text style={[styles.label, { marginTop: 14 }]}>
                  Síntomas / Hallazgos Relevantes
                </Text>
                <TextInput
                  style={[styles.input, styles.textAreaSmall]}
                  value={nuevaEvolucion.sintomas_relevantes}
                  onChangeText={(t) =>
                    setNuevaEvolucion((p) => ({ ...p, sintomas_relevantes: t }))
                  }
                  multiline
                  placeholder="Evolución de síntomas desde la última consulta..."
                  placeholderTextColor="#94a3b8"
                  textAlignVertical="top"
                />

                <Text style={[styles.label, { marginTop: 14 }]}>
                  Intervención / Técnicas / Conducta
                </Text>
                <TextInput
                  style={[styles.input, styles.textAreaSmall]}
                  value={nuevaEvolucion.intervencion_tecnicas}
                  onChangeText={(t) =>
                    setNuevaEvolucion((p) => ({
                      ...p,
                      intervencion_tecnicas: t,
                    }))
                  }
                  multiline
                  placeholder="Procedimiento, técnica terapéutica o ajuste clínico..."
                  placeholderTextColor="#94a3b8"
                  textAlignVertical="top"
                />

                <Text style={[styles.label, { marginTop: 14 }]}>
                  Respuesta del Paciente
                </Text>
                <TextInput
                  style={[styles.input, styles.textAreaSmall]}
                  value={nuevaEvolucion.respuesta_paciente}
                  onChangeText={(t) =>
                    setNuevaEvolucion((p) => ({ ...p, respuesta_paciente: t }))
                  }
                  multiline
                  placeholder="Adherencia, tolerancia o reacción observada..."
                  placeholderTextColor="#94a3b8"
                  textAlignVertical="top"
                />

                <Text style={[styles.label, { marginTop: 14 }]}>
                  Tareas / Recomendaciones
                </Text>
                <TextInput
                  style={[styles.input, styles.textAreaSmall]}
                  value={nuevaEvolucion.tareas_recomendaciones}
                  onChangeText={(t) =>
                    setNuevaEvolucion((p) => ({
                      ...p,
                      tareas_recomendaciones: t,
                    }))
                  }
                  multiline
                  placeholder="Indicaciones para casa o controles..."
                  placeholderTextColor="#94a3b8"
                  textAlignVertical="top"
                />

                <Text style={[styles.label, { marginTop: 14 }]}>
                  Próxima Sesión / Seguimiento
                </Text>
                <TextInput
                  style={styles.input}
                  value={nuevaEvolucion.proxima_sesion}
                  onChangeText={(t) =>
                    setNuevaEvolucion((p) => ({ ...p, proxima_sesion: t }))
                  }
                  placeholder="Ej. Control en 15 días"
                  placeholderTextColor="#94a3b8"
                />

                <TouchableOpacity
                  style={[
                    styles.newEvoBtn,
                    {
                      backgroundColor: accentColor,
                      marginTop: 20,
                      marginBottom: 24,
                    },
                    guardandoEvolucion && { opacity: 0.65 },
                  ]}
                  onPress={registrarEvolucion}
                  disabled={guardandoEvolucion}
                >
                  {guardandoEvolucion ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.newEvoBtnText}>Guardar Evolución</Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </KeyboardAvoidingView>
          </View>
        </Modal>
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
    backgroundColor: "#ffffff",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  closeBtn: { padding: 4 },
  headerTitleContainer: { flex: 1, alignItems: "center", paddingHorizontal: 8 },
  headerTitle: { fontSize: 17, fontWeight: "900", color: "#0f172a" },
  headerSubtitle: {
    fontSize: 12,
    color: "#64748b",
    fontWeight: "600",
    marginTop: 2,
  },
  headerRightActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  pdfBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    justifyContent: "center",
    alignItems: "center",
  },
  saveBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  saveText: { fontWeight: "800", fontSize: 13 },
  tabsRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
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
  formContainer: { padding: 20, paddingBottom: 60 },
  inputGroup: { marginBottom: 20 },
  label: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
    textTransform: "uppercase",
    marginBottom: 8,
  },
  input: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#0f172a",
  },
  textArea: { minHeight: 108 },
  textAreaSmall: { minHeight: 82 },
  mspCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    marginBottom: 20,
  },
  mspTitle: {
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 14,
  },
  vitalsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  vitalItem: {
    width: "31%",
    marginBottom: 12,
  },
  vitalLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
    marginBottom: 4,
  },
  vitalInput: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
    fontWeight: "700",
    color: "#0f172a",
  },
  newEvoBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 15,
    borderRadius: 14,
    marginBottom: 16,
  },
  newEvoBtnText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  emptyEvoBox: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 32,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  emptyEvoText: {
    marginTop: 12,
    fontSize: 14,
    color: "#94a3b8",
    textAlign: "center",
    fontWeight: "600",
  },
  evoCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 12,
  },
  evoHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 10,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  evoSession: { fontSize: 14, fontWeight: "900" },
  evoDate: { fontSize: 12, color: "#64748b", fontWeight: "600" },
  evoLine: { fontSize: 14, color: "#334155", lineHeight: 20, marginBottom: 6 },
  evoLabel: { fontWeight: "800", color: "#0f172a" },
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
  modalidadRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16,
  },
  modChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
    alignItems: "center",
  },
  modChipText: { fontSize: 14, fontWeight: "700", color: "#64748b" },
});
