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
  Modal,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Ionicons } from "@expo/vector-icons";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import SelectorCIE10 from "../components/SelectorCIE10";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";

type TipoDocumento =
  | "certificado_medico"
  | "receta_medica"
  | "asistencia"
  | "proceso_terapeutico"
  | "informe_clinico";

interface PerfilEmisor {
  nombre_completo: string;
  nombre_comercial: string;
  especialidad: string;
  ciudad: string;
  telefono: string;
  color_marca: string;
  registro_senescyt: string;
  codigo_msp: string;
  cedula: string;
}

interface PacienteResumen {
  id: string;
  nombres?: string | null;
  apellidos?: string | null;
  nombre_completo?: string | null;
  identificacion?: string | null;
  tenant_id?: string | null;
}

interface MedicamentoItem {
  id: string;
  nombre: string;
  indicacion: string;
  duracion: string;
}

interface CertificadosRecetasScreenProps {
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

function formatDateLocal(date: Date): string {
  const anio = date.getFullYear();
  const mes = String(date.getMonth() + 1).padStart(2, "0");
  const dia = String(date.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function formatearFechaLarga(date: Date): string {
  return date.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "long",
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

function generarCodigoVerificacion(): string {
  const ahora = new Date();
  const ymd = `${ahora.getFullYear()}${String(ahora.getMonth() + 1).padStart(2, "0")}${String(ahora.getDate()).padStart(2, "0")}`;
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `CLN-${ymd}-${random}`;
}

export default function CertificadosRecetasScreen({
  route,
  navigation,
}: CertificadosRecetasScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const preseleccionado = route.params?.pacientePreseleccionado ?? null;
  const isMedico = userRole === "medico";
  const defaultAccent = isMedico ? "#0d9488" : "#4f46e5";

  const [userId, setUserId] = useState<string | null>(
    sessionParam?.user?.id ?? null,
  );
  const [cargando, setCargando] = useState(true);
  const [generando, setGenerando] = useState(false);

  const [emisor, setEmisor] = useState<PerfilEmisor>({
    nombre_completo: isMedico ? "Dr. Especialista" : "Psic. Especialista",
    nombre_comercial: "Clinesfera",
    especialidad: isMedico ? "Medicina General" : "Psicología Clínica",
    ciudad: "Ecuador",
    telefono: "",
    color_marca: defaultAccent,
    registro_senescyt: "",
    codigo_msp: "",
    cedula: "",
  });

  // Tipo de documento
  const [tipoDoc, setTipoDoc] = useState<TipoDocumento>(
    isMedico ? "certificado_medico" : "asistencia",
  );

  // Paciente
  const [pacienteSeleccionado, setPacienteSeleccionado] =
    useState<PacienteResumen | null>(preseleccionado);
  const [pacienteNombre, setPacienteNombre] = useState(
    preseleccionado
      ? `${preseleccionado.nombres || ""} ${preseleccionado.apellidos || ""}`.trim() ||
          preseleccionado.nombre_completo ||
          ""
      : "",
  );
  const [pacienteIdentificacion, setPacienteIdentificacion] = useState(
    preseleccionado?.identificacion || "",
  );
  const [guardarEnBoveda, setGuardarEnBoveda] = useState(true);

  // Fecha de emisión
  const [fechaEmision, setFechaEmision] = useState<Date>(() => new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Campos de certificados e informes
  const [diagnosticoCie10, setDiagnosticoCie10] = useState("");
  const [diasReposo, setDiasReposo] = useState("2");
  const [horaAtencion, setHoraAtencion] = useState("10:00");
  const [frecuenciaSesiones, setFrecuenciaSesiones] = useState("Semanal");
  const [detalleTexto, setDetalleTexto] = useState("");
  const [recomendaciones, setRecomendaciones] = useState("");

  // Campos específicos de Receta Médica
  const [medicamentos, setMedicamentos] = useState<MedicamentoItem[]>([
    {
      id: "med_1",
      nombre: "",
      indicacion: "",
      duracion: "",
    },
  ]);

  // Modal selector de pacientes
  const [modalPacientes, setModalPacientes] = useState(false);
  const [pacientes, setPacientes] = useState<PacienteResumen[]>([]);
  const [busquedaPaciente, setBusquedaPaciente] = useState("");
  const [cargandoPacientes, setCargandoPacientes] = useState(false);

  const accentColor = emisor.color_marca || defaultAccent;

  const opcionesDocumento: {
    key: TipoDocumento;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
  }[] = isMedico
    ? [
        {
          key: "certificado_medico",
          label: "Certificado Médico",
          icon: "medkit-outline",
        },
        {
          key: "receta_medica",
          label: "Receta (Rp.)",
          icon: "document-text-outline",
        },
        {
          key: "asistencia",
          label: "Asistencia",
          icon: "checkmark-circle-outline",
        },
      ]
    : [
        {
          key: "asistencia",
          label: "Asistencia",
          icon: "checkmark-circle-outline",
        },
        {
          key: "proceso_terapeutico",
          label: "Constancia",
          icon: "ribbon-outline",
        },
        {
          key: "informe_clinico",
          label: "Informe / Derivación",
          icon: "document-text-outline",
        },
      ];

  const cargarEmisor = useCallback(async () => {
    try {
      let currentSession = sessionParam;
      if (!currentSession?.user?.id) {
        const { data } = await supabase.auth.getSession();
        currentSession = data.session;
      }

      if (!currentSession?.user?.id) {
        setCargando(false);
        return;
      }

      const uid = currentSession.user.id;
      setUserId(uid);

      const { data } = isMedico
        ? await supabase
            .from("perfil_medico")
            .select("*")
            .eq("medico_id", uid)
            .maybeSingle()
        : await supabase
            .from("perfil_psicologo")
            .select("*")
            .eq("psicologo_id", uid)
            .maybeSingle();

      if (data) {
        const d = data as Record<string, unknown>;
        const full =
          `${String(d.nombres || "")} ${String(d.apellidos || "")}`.trim();
        const prefijo = isMedico ? "Dr." : "Psic.";
        const nombreFinal =
          full &&
          !full.toLowerCase().startsWith("dr.") &&
          !full.toLowerCase().startsWith("dra.") &&
          !full.toLowerCase().startsWith("psic.")
            ? `${prefijo} ${full}`
            : full || (isMedico ? "Dr. Especialista" : "Psic. Especialista");

        setEmisor({
          nombre_completo: nombreFinal,
          nombre_comercial: String(d.nombre_comercial || "Clinesfera"),
          especialidad: String(
            d.especialidad ||
              (isMedico ? "Medicina General" : "Psicología Clínica"),
          ),
          ciudad: String(d.ciudad || "Ecuador"),
          telefono: String(d.telefono || ""),
          color_marca: String(d.color_marca || defaultAccent),
          registro_senescyt: String(d.registro_senescyt || ""),
          codigo_msp: String(d.codigo_msp || ""),
          cedula: String(d.cedula || ""),
        });
      }
    } catch (error) {
      console.error("Error cargando perfil emisor:", error);
    } finally {
      setCargando(false);
    }
  }, [sessionParam, isMedico, defaultAccent]);

  useEffect(() => {
    cargarEmisor();
  }, [cargarEmisor]);

  const abrirSelectorPacientes = async () => {
    setModalPacientes(true);
    setCargandoPacientes(true);
    try {
      if (!userId) return;
      const { data, error } = isMedico
        ? await supabase
            .from("pacientes")
            .select(
              "id, nombres, apellidos, nombre_completo, identificacion, tenant_id",
            )
            .eq("medico_id", userId)
            .order("apellidos", { ascending: true })
        : await supabase
            .from("pacientes")
            .select(
              "id, nombres, apellidos, nombre_completo, identificacion, tenant_id",
            )
            .eq("psicologo_id", userId)
            .order("apellidos", { ascending: true });

      if (!error && data) {
        setPacientes(data as PacienteResumen[]);
      }
    } catch (error) {
      console.error("Error cargando pacientes:", error);
    } finally {
      setCargandoPacientes(false);
    }
  };

  const seleccionarPaciente = (item: PacienteResumen) => {
    const nombre =
      `${item.nombres || ""} ${item.apellidos || ""}`.trim() ||
      item.nombre_completo ||
      "";
    setPacienteSeleccionado(item);
    setPacienteNombre(nombre);
    setPacienteIdentificacion(item.identificacion || "");
    setModalPacientes(false);
    setBusquedaPaciente("");
  };

  const agregarMedicamento = () => {
    setMedicamentos((prev) => [
      ...prev,
      {
        id: `med_${Date.now()}`,
        nombre: "",
        indicacion: "",
        duracion: "",
      },
    ]);
  };

  const actualizarMedicamento = (
    id: string,
    campo: "nombre" | "indicacion" | "duracion",
    valor: string,
  ) => {
    setMedicamentos((prev) =>
      prev.map((m) => (m.id === id ? { ...m, [campo]: valor } : m)),
    );
  };

  const eliminarMedicamento = (id: string) => {
    setMedicamentos((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((m) => m.id !== id);
    });
  };

  const construirHtmlDocumento = (
    codigoVerificacion: string,
  ): {
    tituloArchivo: string;
    categoriaBoveda: string;
    html: string;
  } => {
    const fechaLarga = formatearFechaLarga(fechaEmision);
    const idPacienteTexto = pacienteIdentificacion.trim() || "No registrada";
    const nombrePac = pacienteNombre.trim();

    const credencialesHtml = isMedico
      ? [
          emisor.registro_senescyt
            ? `Reg. SENESCYT: ${escaparHtml(emisor.registro_senescyt)}`
            : "",
          emisor.codigo_msp
            ? `Código MSP: ${escaparHtml(emisor.codigo_msp)}`
            : "",
        ]
          .filter(Boolean)
          .join(" &nbsp;|&nbsp; ")
      : emisor.cedula
        ? `C.I.: ${escaparHtml(emisor.cedula)}`
        : "";

    let tituloDocumento = "CERTIFICADO DE ASISTENCIA";
    let categoriaBoveda = "Certificado Clínico";
    let cuerpoHtml = "";

    if (tipoDoc === "certificado_medico") {
      tituloDocumento = "CERTIFICADO MÉDICO";
      categoriaBoveda = "Certificado Médico";
      const diasNum = parseInt(diasReposo.trim(), 10);
      const textoReposo =
        !Number.isNaN(diasNum) && diasNum > 0
          ? `<p>Se recomienda <strong>reposo médico absoluto por ${diasNum} día(s)</strong> a partir del ${escaparHtml(fechaLarga)}.</p>`
          : "";

      cuerpoHtml = `
        <p>Certifico que el/la paciente <strong>${escaparHtml(nombrePac)}</strong>, portador(a) del documento de identidad N.º <strong>${escaparHtml(idPacienteTexto)}</strong>, fue evaluado(a) en consulta médica el día <strong>${escaparHtml(fechaLarga)}</strong>.</p>
        ${diagnosticoCie10.trim() ? `<div class="box"><strong>Impresión Diagnóstica (CIE-10):</strong><br/>${escaparHtml(diagnosticoCie10.trim())}</div>` : ""}
        ${textoReposo}
        ${detalleTexto.trim() ? `<p><strong>Observaciones Clínicas:</strong><br/>${escaparHtml(detalleTexto.trim())}</p>` : ""}
        ${recomendaciones.trim() ? `<p><strong>Recomendaciones:</strong><br/>${escaparHtml(recomendaciones.trim())}</p>` : ""}
        <p>Es todo cuanto puedo certificar en honor a la verdad para los fines pertinentes que el/la interesado(a) considere.</p>
      `;
    } else if (tipoDoc === "receta_medica") {
      tituloDocumento = "RECETA MÉDICA (Rp.)";
      categoriaBoveda = "Receta Médica";
      const medsValidos = medicamentos.filter(
        (m) => m.nombre.trim().length > 0,
      );
      const filasMeds = medsValidos
        .map(
          (m, i) => `
          <tr>
            <td style="width:32px; font-weight:bold; color:${accentColor};">${i + 1}.</td>
            <td>
              <strong>${escaparHtml(m.nombre.trim())}</strong>
              ${m.indicacion.trim() ? `<div style="color:#334155; margin-top:3px;">${escaparHtml(m.indicacion.trim())}</div>` : ""}
            </td>
            <td style="width:120px; text-align:right; color:#475569; font-weight:600;">${escaparHtml(m.duracion.trim() || "Según indicación")}</td>
          </tr>
        `,
        )
        .join("");

      cuerpoHtml = `
        <div class="patient-grid">
          <div><strong>Paciente:</strong> ${escaparHtml(nombrePac)}</div>
          <div><strong>Cédula / ID:</strong> ${escaparHtml(idPacienteTexto)}</div>
          <div><strong>Fecha:</strong> ${escaparHtml(fechaLarga)}</div>
          ${diagnosticoCie10.trim() ? `<div><strong>Diagnóstico (CIE-10):</strong> ${escaparHtml(diagnosticoCie10.trim())}</div>` : ""}
        </div>
        <h3 class="rp-title">Rp. / Prescripción Farmacológica</h3>
        <table class="rx-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Medicamento e Indicaciones</th>
              <th style="text-align:right;">Duración</th>
            </tr>
          </thead>
          <tbody>
            ${filasMeds}
          </tbody>
        </table>
        ${recomendaciones.trim() ? `<div class="box"><strong>Indicaciones Generales y Signos de Alarma:</strong><br/>${escaparHtml(recomendaciones.trim())}</div>` : ""}
      `;
    } else if (tipoDoc === "asistencia") {
      tituloDocumento = "CERTIFICADO DE ASISTENCIA";
      categoriaBoveda = "Certificado de Asistencia";
      cuerpoHtml = `
        <p>Por medio de la presente certifico que <strong>${escaparHtml(nombrePac)}</strong>, con documento de identidad N.º <strong>${escaparHtml(idPacienteTexto)}</strong>, asistió a su ${isMedico ? "consulta médica" : "sesión psicológica"} el día <strong>${escaparHtml(fechaLarga)}</strong>${horaAtencion.trim() ? ` a las <strong>${escaparHtml(horaAtencion.trim())}</strong>` : ""}.</p>
        ${detalleTexto.trim() ? `<p><strong>Observaciones:</strong><br/>${escaparHtml(detalleTexto.trim())}</p>` : ""}
        <p>Se extiende la presente constancia a petición de la parte interesada para los fines justificativos correspondientes.</p>
      `;
    } else if (tipoDoc === "proceso_terapeutico") {
      tituloDocumento = "CONSTANCIA DE PROCESO TERAPÉUTICO";
      categoriaBoveda = "Constancia Psicológica";
      cuerpoHtml = `
        <p>Certifico que <strong>${escaparHtml(nombrePac)}</strong>, identificado(a) con N.º <strong>${escaparHtml(idPacienteTexto)}</strong>, se encuentra asistiendo de manera regular a proceso de atención psicológica bajo mi seguimiento clínico con frecuencia <strong>${escaparHtml(frecuenciaSesiones.trim() || "regular")}</strong>.</p>
        ${detalleTexto.trim() ? `<p><strong>Detalle y Alcance:</strong><br/>${escaparHtml(detalleTexto.trim())}</p>` : ""}
        ${recomendaciones.trim() ? `<p><strong>Recomendaciones:</strong><br/>${escaparHtml(recomendaciones.trim())}</p>` : ""}
        <p>Esta constancia se emite resguardando el secreto profesional y la confidencialidad de la información clínica.</p>
      `;
    } else {
      tituloDocumento = "INFORME Y DERIVACIÓN CLÍNICA";
      categoriaBoveda = "Informe Clínico";
      cuerpoHtml = `
        <div class="patient-grid">
          <div><strong>Paciente:</strong> ${escaparHtml(nombrePac)}</div>
          <div><strong>Cédula / ID:</strong> ${escaparHtml(idPacienteTexto)}</div>
          <div><strong>Fecha de emisión:</strong> ${escaparHtml(fechaLarga)}</div>
        </div>
        ${diagnosticoCie10.trim() ? `<div class="box"><strong>Valoración / Impresión Clínica (CIE-10):</strong><br/>${escaparHtml(diagnosticoCie10.trim())}</div>` : ""}
        ${detalleTexto.trim() ? `<p><strong>Síntesis Clínica:</strong><br/>${escaparHtml(detalleTexto.trim())}</p>` : ""}
        ${recomendaciones.trim() ? `<p><strong>Recomendaciones / Motivo de Derivación:</strong><br/>${escaparHtml(recomendaciones.trim())}</p>` : ""}
      `;
    }

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <style>
            @page { margin: 28px; }
            body {
              font-family: Helvetica, Arial, sans-serif;
              color: #0f172a;
              font-size: 13px;
              line-height: 1.6;
              padding: 16px;
            }
            .header {
              border-bottom: 3px solid ${accentColor};
              padding-bottom: 14px;
              margin-bottom: 22px;
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
            }
            .brand {
              font-size: 20px;
              font-weight: 800;
              color: ${accentColor};
              margin: 0;
            }
            .prof-meta {
              font-size: 12px;
              color: #334155;
              margin-top: 4px;
            }
            .doc-code {
              text-align: right;
              font-size: 11px;
              color: #64748b;
            }
            .doc-title {
              text-align: center;
              font-size: 17px;
              font-weight: 800;
              letter-spacing: 0.8px;
              color: #0f172a;
              background: #f8fafc;
              border: 1px solid #e2e8f0;
              padding: 10px 14px;
              border-radius: 8px;
              margin-bottom: 20px;
            }
            .patient-grid {
              background: #f8fafc;
              border: 1px solid #e2e8f0;
              border-radius: 8px;
              padding: 12px 14px;
              margin-bottom: 18px;
              font-size: 12.5px;
            }
            .patient-grid div { margin-bottom: 4px; }
            .box {
              background: #f8fafc;
              border-left: 4px solid ${accentColor};
              padding: 10px 14px;
              border-radius: 6px;
              margin: 14px 0;
            }
            .rp-title {
              color: ${accentColor};
              font-size: 14px;
              margin: 16px 0 8px 0;
              text-transform: uppercase;
            }
            .rx-table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 16px;
            }
            .rx-table th {
              text-align: left;
              font-size: 11px;
              text-transform: uppercase;
              color: #64748b;
              border-bottom: 2px solid #cbd5e1;
              padding: 8px 6px;
            }
            .rx-table td {
              padding: 10px 6px;
              border-bottom: 1px solid #e2e8f0;
              vertical-align: top;
            }
            .signature-block {
              margin-top: 56px;
              text-align: center;
            }
            .sig-line {
              width: 240px;
              border-top: 1.5px solid #334155;
              margin: 0 auto 8px auto;
            }
            .sig-name {
              font-weight: 800;
              font-size: 14px;
              color: #0f172a;
            }
            .sig-sub {
              font-size: 11.5px;
              color: #475569;
            }
            .footer {
              margin-top: 38px;
              padding-top: 10px;
              border-top: 1px solid #e2e8f0;
              font-size: 10px;
              color: #94a3b8;
              text-align: center;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="brand">${escaparHtml(emisor.nombre_comercial)}</h1>
              <div class="prof-meta">
                <strong>${escaparHtml(emisor.nombre_completo)}</strong> • ${escaparHtml(emisor.especialidad)}<br/>
                ${credencialesHtml ? `${credencialesHtml}<br/>` : ""}
                ${escaparHtml(emisor.ciudad)}${emisor.telefono ? ` • Tel: ${escaparHtml(emisor.telefono)}` : ""}
              </div>
            </div>
            <div class="doc-code">
              <strong>Fecha:</strong> ${escaparHtml(formatDateLocal(fechaEmision))}<br/>
              <strong>Código:</strong> ${escaparHtml(codigoVerificacion)}
            </div>
          </div>

          <div class="doc-title">${tituloDocumento}</div>

          ${cuerpoHtml}

          <div class="signature-block">
            <div class="sig-line"></div>
            <div class="sig-name">${escaparHtml(emisor.nombre_completo)}</div>
            <div class="sig-sub">${escaparHtml(emisor.especialidad)}</div>
            ${credencialesHtml ? `<div class="sig-sub">${credencialesHtml}</div>` : ""}
          </div>

          <div class="footer">
            Documento emitido digitalmente a través de Clinesfera • Código de verificación: ${escaparHtml(codigoVerificacion)}
          </div>
        </body>
      </html>
    `;

    const tituloArchivo = `${tipoDoc}_${nombrePac.replace(/[^a-zA-Z0-9]/g, "_")}_${formatDateLocal(fechaEmision)}.pdf`;
    return { tituloArchivo, categoriaBoveda, html };
  };

  const generarYCompartirPdf = async () => {
    if (!pacienteNombre.trim()) {
      Alert.alert(
        "Paciente requerido",
        "Ingresa o selecciona el nombre del paciente.",
      );
      return;
    }

    if (
      tipoDoc === "receta_medica" &&
      !medicamentos.some((m) => m.nombre.trim().length > 0)
    ) {
      Alert.alert(
        "Receta vacía",
        "Agrega al menos un medicamento en la prescripción.",
      );
      return;
    }

    setGenerando(true);
    try {
      const codigo = generarCodigoVerificacion();
      const { tituloArchivo, categoriaBoveda, html } =
        construirHtmlDocumento(codigo);

      const { uri } = await Print.printToFileAsync({ html });

      // Si hay paciente registrado seleccionado y el usuario eligió guardar en bóveda
      if (guardarEnBoveda && pacienteSeleccionado?.id && userId) {
        try {
          const response = await fetch(uri);
          const arrayBuffer = await response.arrayBuffer();
          const storagePath = `${userId}/${pacienteSeleccionado.id}/${Date.now()}_${tituloArchivo}`;

          const { error: upErr } = await supabase.storage
            .from("documentos_pacientes")
            .upload(storagePath, arrayBuffer, {
              contentType: "application/pdf",
              upsert: false,
            });

          if (!upErr) {
            let tenantIdDestino = pacienteSeleccionado.tenant_id ?? null;
            if (!tenantIdDestino) {
              const { data: tu } = await supabase
                .from("tenant_users")
                .select("tenant_id")
                .eq("usuario_id", userId)
                .maybeSingle();
              tenantIdDestino = tu?.tenant_id ?? null;
            }

            if (isMedico) {
              await supabase.from("documentos_clinicos").insert([
                {
                  tenant_id: tenantIdDestino,
                  paciente_id: pacienteSeleccionado.id,
                  medico_id: userId,
                  storage_path: storagePath,
                  mime_type: "application/pdf",
                  size_bytes: arrayBuffer.byteLength,
                  categoria: categoriaBoveda,
                },
              ]);
            } else {
              await supabase.from("documentos_clinicos").insert([
                {
                  tenant_id: tenantIdDestino,
                  paciente_id: pacienteSeleccionado.id,
                  psicologo_id: userId,
                  storage_path: storagePath,
                  mime_type: "application/pdf",
                  size_bytes: arrayBuffer.byteLength,
                  categoria: categoriaBoveda,
                },
              ]);
            }
          }
        } catch (vaultErr) {
          console.warn("No se pudo respaldar en bóveda:", vaultErr);
        }
      }

      const sharingAvailable = await Sharing.isAvailableAsync();
      if (sharingAvailable) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: `${categoriaBoveda} - ${pacienteNombre.trim()}`,
        });
      } else {
        await Print.printAsync({ html });
      }
    } catch (err: unknown) {
      Alert.alert(
        "Error generando PDF",
        err instanceof Error ? err.message : "Intenta nuevamente.",
      );
    } finally {
      setGenerando(false);
    }
  };

  const pacientesFiltrados = pacientes.filter((p) => {
    const q = busquedaPaciente.trim().toLowerCase();
    if (!q) return true;
    const texto =
      `${p.nombres || ""} ${p.apellidos || ""} ${p.nombre_completo || ""} ${p.identificacion || ""}`.toLowerCase();
    return texto.includes(q);
  });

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
            <Text style={styles.headerTitle}>
              {isMedico ? "Certificados y Recetas" : "Certificados e Informes"}
            </Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              {emisor.nombre_completo}
            </Text>
          </View>

          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* SELECTOR DE TIPO DE DOCUMENTO */}
          <View style={styles.typeRow}>
            {opcionesDocumento.map((op) => {
              const activo = tipoDoc === op.key;
              return (
                <TouchableOpacity
                  key={op.key}
                  style={[
                    styles.typeCard,
                    activo && {
                      backgroundColor: accentColor,
                      borderColor: accentColor,
                    },
                  ]}
                  onPress={() => setTipoDoc(op.key)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={op.icon}
                    size={20}
                    color={activo ? "#ffffff" : "#475569"}
                  />
                  <Text
                    style={[styles.typeLabel, activo && { color: "#ffffff" }]}
                    numberOfLines={2}
                  >
                    {op.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* DATOS DEL PACIENTE */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.sectionTitle}>Datos del Paciente</Text>
              <TouchableOpacity
                style={[styles.pickBtn, { borderColor: accentColor }]}
                onPress={abrirSelectorPacientes}
              >
                <Ionicons name="people-outline" size={15} color={accentColor} />
                <Text style={[styles.pickBtnText, { color: accentColor }]}>
                  Elegir
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Nombre Completo *</Text>
            <TextInput
              style={styles.input}
              value={pacienteNombre}
              onChangeText={(t) => {
                setPacienteNombre(t);
                if (pacienteSeleccionado) setPacienteSeleccionado(null);
              }}
              placeholder="Ej. Ana María Gómez"
              placeholderTextColor="#94a3b8"
            />

            <View style={styles.rowInputs}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.label}>Cédula / Pasaporte</Text>
                <TextInput
                  style={styles.input}
                  value={pacienteIdentificacion}
                  onChangeText={setPacienteIdentificacion}
                  placeholder="Ej. 1002345678"
                  placeholderTextColor="#94a3b8"
                />
              </View>
              <View style={{ flex: 1, marginLeft: 8 }}>
                <Text style={styles.label}>Fecha de Emisión</Text>
                <TouchableOpacity
                  style={styles.dateBtn}
                  onPress={() => setShowDatePicker(true)}
                >
                  <Ionicons
                    name="calendar-outline"
                    size={17}
                    color={accentColor}
                  />
                  <Text style={styles.dateBtnText}>
                    {formatDateLocal(fechaEmision)}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {showDatePicker && (
              <DateTimePicker
                value={fechaEmision}
                mode="date"
                display="default"
                onChange={(_e, d) => {
                  setShowDatePicker(Platform.OS === "ios");
                  if (d) setFechaEmision(d);
                }}
              />
            )}

            {pacienteSeleccionado ? (
              <TouchableOpacity
                style={styles.vaultCheckRow}
                onPress={() => setGuardarEnBoveda((prev) => !prev)}
              >
                <Ionicons
                  name={guardarEnBoveda ? "checkbox" : "square-outline"}
                  size={20}
                  color={accentColor}
                />
                <Text style={styles.vaultCheckText}>
                  Guardar copia automática en la bóveda del paciente
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* CONTENIDO SEGÚN TIPO DE DOCUMENTO */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Contenido del Documento</Text>

            {tipoDoc === "receta_medica" ? (
              <>
                <SelectorCIE10
                  label="Diagnóstico (CIE-10)"
                  value={diagnosticoCie10}
                  onChangeText={setDiagnosticoCie10}
                  placeholder="Ej. J03.9 - Amigdalitis aguda, no especificada"
                  accentColor={accentColor}
                  isMedico={isMedico}
                />

                <View style={styles.cardHeaderRow}>
                  <Text style={styles.label}>Medicamentos (Rp.)</Text>
                  <TouchableOpacity
                    style={[styles.addMedBtn, { backgroundColor: accentColor }]}
                    onPress={agregarMedicamento}
                  >
                    <Ionicons name="add" size={16} color="#ffffff" />
                    <Text style={styles.addMedBtnText}>Agregar</Text>
                  </TouchableOpacity>
                </View>

                {medicamentos.map((med, idx) => (
                  <View key={med.id} style={styles.medBox}>
                    <View style={styles.medBoxHeader}>
                      <Text style={[styles.medIndex, { color: accentColor }]}>
                        Medicamento #{idx + 1}
                      </Text>
                      {medicamentos.length > 1 ? (
                        <TouchableOpacity
                          onPress={() => eliminarMedicamento(med.id)}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={18}
                            color="#ef4444"
                          />
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    <TextInput
                      style={styles.medInput}
                      value={med.nombre}
                      onChangeText={(t) =>
                        actualizarMedicamento(med.id, "nombre", t)
                      }
                      placeholder="Nombre genérico / concentración (ej. Paracetamol 500mg)"
                      placeholderTextColor="#94a3b8"
                    />
                    <TextInput
                      style={styles.medInput}
                      value={med.indicacion}
                      onChangeText={(t) =>
                        actualizarMedicamento(med.id, "indicacion", t)
                      }
                      placeholder="Posología (ej. 1 tableta vía oral cada 8 horas)"
                      placeholderTextColor="#94a3b8"
                    />
                    <TextInput
                      style={[styles.medInput, { marginBottom: 0 }]}
                      value={med.duracion}
                      onChangeText={(t) =>
                        actualizarMedicamento(med.id, "duracion", t)
                      }
                      placeholder="Duración (ej. Por 5 días)"
                      placeholderTextColor="#94a3b8"
                    />
                  </View>
                ))}

                <Text style={[styles.label, { marginTop: 6 }]}>
                  Indicaciones Generales / Signos de Alarma
                </Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={recomendaciones}
                  onChangeText={setRecomendaciones}
                  multiline
                  textAlignVertical="top"
                  placeholder="Hidratación, control en 72 horas, acudir a urgencias si..."
                  placeholderTextColor="#94a3b8"
                />
              </>
            ) : (
              <>
                {(tipoDoc === "certificado_medico" ||
                  tipoDoc === "informe_clinico") && (
                  <SelectorCIE10
                    label={
                      isMedico
                        ? "Diagnóstico / Código CIE-10"
                        : "Valoración / Código CIE-10"
                    }
                    value={diagnosticoCie10}
                    onChangeText={setDiagnosticoCie10}
                    placeholder={
                      isMedico
                        ? "Ej. J00 - Rinofaringitis aguda"
                        : "Ej. F41.1 - Trastorno de ansiedad generalizada"
                    }
                    accentColor={accentColor}
                    isMedico={isMedico}
                  />
                )}

                {tipoDoc === "certificado_medico" && (
                  <>
                    <Text style={styles.label}>
                      Días de Reposo (0 si no aplica)
                    </Text>
                    <TextInput
                      style={styles.input}
                      value={diasReposo}
                      onChangeText={setDiasReposo}
                      keyboardType="numeric"
                      placeholder="Ej. 2"
                      placeholderTextColor="#94a3b8"
                    />
                  </>
                )}

                {tipoDoc === "asistencia" && (
                  <>
                    <Text style={styles.label}>Hora de Atención</Text>
                    <TextInput
                      style={styles.input}
                      value={horaAtencion}
                      onChangeText={setHoraAtencion}
                      placeholder="Ej. 10:00"
                      placeholderTextColor="#94a3b8"
                    />
                  </>
                )}

                {tipoDoc === "proceso_terapeutico" && (
                  <>
                    <Text style={styles.label}>Frecuencia de Sesiones</Text>
                    <TextInput
                      style={styles.input}
                      value={frecuenciaSesiones}
                      onChangeText={setFrecuenciaSesiones}
                      placeholder="Ej. Semanal / Quincenal"
                      placeholderTextColor="#94a3b8"
                    />
                  </>
                )}

                <Text style={styles.label}>
                  {tipoDoc === "informe_clinico"
                    ? "Síntesis Clínica"
                    : "Observaciones Clínicas"}
                </Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={detalleTexto}
                  onChangeText={setDetalleTexto}
                  multiline
                  textAlignVertical="top"
                  placeholder="Describe los detalles relevantes que deben constar en el documento..."
                  placeholderTextColor="#94a3b8"
                />

                {tipoDoc !== "asistencia" && (
                  <>
                    <Text style={styles.label}>Recomendaciones</Text>
                    <TextInput
                      style={[styles.input, styles.textAreaSmall]}
                      value={recomendaciones}
                      onChangeText={setRecomendaciones}
                      multiline
                      textAlignVertical="top"
                      placeholder="Indicaciones, controles o derivación..."
                      placeholderTextColor="#94a3b8"
                    />
                  </>
                )}
              </>
            )}
          </View>

          {/* BOTÓN GENERAR PDF */}
          <TouchableOpacity
            style={[
              styles.generateBtn,
              { backgroundColor: accentColor },
              generando && { opacity: 0.65 },
            ]}
            onPress={generarYCompartirPdf}
            disabled={generando}
            activeOpacity={0.85}
          >
            {generando ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <>
                <Ionicons
                  name="document-attach-outline"
                  size={21}
                  color="#ffffff"
                />
                <Text style={styles.generateBtnText}>
                  Generar y Compartir PDF
                </Text>
              </>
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
                <Text style={styles.modalTitle}>Seleccionar Paciente</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalPacientes(false)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <View style={styles.searchBox}>
                <Ionicons name="search" size={18} color="#94a3b8" />
                <TextInput
                  style={styles.searchInput}
                  value={busquedaPaciente}
                  onChangeText={setBusquedaPaciente}
                  placeholder="Buscar por nombre o cédula..."
                  placeholderTextColor="#94a3b8"
                />
              </View>

              {cargandoPacientes ? (
                <ActivityIndicator
                  size="large"
                  color={accentColor}
                  style={{ marginVertical: 32 }}
                />
              ) : pacientesFiltrados.length === 0 ? (
                <Text style={styles.emptyModalText}>
                  No se encontraron pacientes registrados.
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
                        onPress={() => seleccionarPaciente(item)}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.patientRowName}>{nombre}</Text>
                          <Text style={styles.patientRowSub}>
                            {item.identificacion
                              ? `ID: ${item.identificacion}`
                              : "Sin identificación"}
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
  scrollContent: { padding: 20, paddingBottom: 50, gap: 16 },
  typeRow: { flexDirection: "row", gap: 8 },
  typeCard: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 6,
  },
  typeLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#334155",
    textAlign: "center",
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cardHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 12,
  },
  pickBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1.5,
    marginBottom: 12,
  },
  pickBtnText: { fontSize: 12, fontWeight: "800" },
  rowInputs: { flexDirection: "row" },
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
    marginBottom: 14,
  },
  textArea: { minHeight: 100 },
  textAreaSmall: { minHeight: 76 },
  dateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 13,
    marginBottom: 14,
  },
  dateBtnText: { fontSize: 14, fontWeight: "700", color: "#0f172a" },
  vaultCheckRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  vaultCheckText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "700",
    color: "#334155",
  },
  addMedBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  addMedBtnText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  medBox: {
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 12,
  },
  medBoxHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  medIndex: { fontSize: 12, fontWeight: "900" },
  medInput: {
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
  generateBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
    borderRadius: 16,
  },
  generateBtnText: { color: "#ffffff", fontSize: 16, fontWeight: "900" },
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
    marginBottom: 14,
  },
  modalTitle: { fontSize: 19, fontWeight: "900", color: "#0f172a" },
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
    marginBottom: 14,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: "#0f172a" },
  emptyModalText: {
    textAlign: "center",
    color: "#94a3b8",
    fontSize: 14,
    paddingVertical: 28,
  },
  patientRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  patientRowName: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  patientRowSub: { fontSize: 12, color: "#64748b", marginTop: 2 },
});
