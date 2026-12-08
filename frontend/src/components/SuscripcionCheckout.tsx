"use client";

import { useState, useEffect, useCallback, ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";

interface SuscripcionCheckoutProps {
  rol: "psicologo" | "medico";
}

interface Plan {
  id: string;
  nombre: string;
  descripcion: string;
  precio_mensual: number;
  precio_anual: number;
  caracteristicas: string[];
}

interface DatosBancarios {
  banco: string;
  tipo_cuenta: string;
  cuentas: string[];
  titular: string;
  identificacion: string;
  whatsapp: string;
}

interface Desglose {
  total: number;
}

type EstadoSuscripcion =
  | "trialing"
  | "active"
  | "grace_period"
  | "restricted"
  | "canceled";

interface SuscripcionActual {
  id: string;
  plan_id: string;
  plan_nombre: string;
  estado: EstadoSuscripcion;
  ciclo_inicio: string;
  ciclo_fin: string;
  trial_fin: string | null;
}

interface PagoHistorial {
  id: string;
  referencia_unica: string;
  entidad_id: string;
  ciclo: "mensual" | "anual" | null;
  monto: number;
  monto_esperado: number | null;
  estado: string;
  comprobante_url: string | null;
  fecha_creacion: string;
  fecha_validacion: string | null;
  plan_nombre?: string;
}

const ESTADOS_PAGO_EN_PROCESO = new Set([
  "pendiente_pago",
  "comprobante_recibido",
  "en_revision",
  "requiere_informacion",
  "informacion_adicional_requerida",
]);

const MAX_TAMANO_COMPROBANTE = 5 * 1024 * 1024; // 5 MB exactos
const TIPOS_MIME_PERMITIDOS = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);
const EXTENSIONES_PERMITIDAS = new Set(["pdf", "jpg", "jpeg", "png"]);

type ResultadoValidacionArchivo =
  | {
      valido: true;
      extensionSegura: "pdf" | "jpg" | "png";
      mimeSeguro: string;
    }
  | {
      valido: false;
      error: string;
    };

const validarFirmaBinaria = async (
  file: File,
): Promise<{ valido: boolean; tipoDetectado?: "pdf" | "jpg" | "png" }> => {
  const buffer = await file.slice(0, 4).arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 4) return { valido: false };

  // PDF: %PDF (25 50 44 46)
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    return { valido: true, tipoDetectado: "pdf" };
  }

  // PNG: 89 50 4E 47
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { valido: true, tipoDetectado: "png" };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valido: true, tipoDetectado: "jpg" };
  }

  return { valido: false };
};

const validarArchivoComprobante = async (
  file: File,
): Promise<ResultadoValidacionArchivo> => {
  if (file.size <= 0) {
    return { valido: false, error: "El archivo seleccionado está vacío." };
  }

  if (file.size > MAX_TAMANO_COMPROBANTE) {
    return {
      valido: false,
      error: `El comprobante supera el límite de 5 MB (tu archivo pesa ${(file.size / 1024 / 1024).toFixed(2)} MB).`,
    };
  }

  const ext = (file.name.split(".").pop() || "").toLowerCase();
  if (!EXTENSIONES_PERMITIDAS.has(ext)) {
    return {
      valido: false,
      error: "Formato no permitido. Sube únicamente archivos PDF, JPG o PNG.",
    };
  }

  if (file.type && !TIPOS_MIME_PERMITIDOS.has(file.type.toLowerCase())) {
    return {
      valido: false,
      error: "El tipo de archivo no es válido. Solo se aceptan PDF, JPG o PNG.",
    };
  }

  const firma = await validarFirmaBinaria(file);
  if (!firma.valido || !firma.tipoDetectado) {
    return {
      valido: false,
      error:
        "El archivo está dañado o no corresponde realmente a un PDF, JPG o PNG válido.",
    };
  }

  const mimePorTipo: Record<"pdf" | "jpg" | "png", string> = {
    pdf: "application/pdf",
    jpg: "image/jpeg",
    png: "image/png",
  };

  return {
    valido: true,
    extensionSegura: firma.tipoDetectado,
    mimeSeguro: mimePorTipo[firma.tipoDetectado],
  };
};

const parsearPrecio = (valor: unknown): number => {
  if (valor === null || valor === undefined || valor === "") return 0;
  const num = Number(valor);
  return Number.isFinite(num) && num >= 0 ? num : 0;
};

const parsearCaracteristicas = (
  valor: unknown,
  fallback: string[],
): string[] => {
  if (Array.isArray(valor)) {
    const limpias = valor.map(String).filter(Boolean);
    return limpias.length > 0 ? limpias : fallback;
  }
  if (typeof valor === "string") {
    try {
      const parsed = JSON.parse(valor);
      if (Array.isArray(parsed)) {
        const limpias = parsed.map(String).filter(Boolean);
        return limpias.length > 0 ? limpias : fallback;
      }
    } catch {
      return fallback;
    }
  }
  return fallback;
};

const calcularAhorroAnual = (precioMensual: number, precioAnual: number) => {
  const totalSinDescuento = precioMensual * 12;
  if (
    precioMensual <= 0 ||
    precioAnual <= 0 ||
    precioAnual >= totalSinDescuento
  ) {
    return {
      tieneAhorro: false,
      totalSinDescuento,
      ahorroDolares: 0,
      porcentaje: 0,
      etiquetaMeses: null as string | null,
    };
  }

  const ahorroDolares = totalSinDescuento - precioAnual;
  const porcentaje = Math.round((ahorroDolares / totalSinDescuento) * 100);
  const mesesExactos = ahorroDolares / precioMensual;
  const mesesRedondeados = Math.round(mesesExactos);
  const esCercanoAEntero =
    mesesRedondeados >= 1 && Math.abs(mesesExactos - mesesRedondeados) < 0.15;

  const etiquetaMeses = esCercanoAEntero
    ? mesesRedondeados === 1
      ? "1 mes gratis"
      : `${mesesRedondeados} meses gratis`
    : null;

  return {
    tieneAhorro: true,
    totalSinDescuento,
    ahorroDolares,
    porcentaje,
    etiquetaMeses,
  };
};

const extraerRutaStorage = (rutaOUrl: string, bucket: string): string => {
  const limpia = rutaOUrl.trim();
  if (!limpia) return "";

  const sinQuery = limpia.split("?")[0];
  const marcador = `/${bucket}/`;
  const idx = sinQuery.indexOf(marcador);

  if (idx !== -1) {
    return decodeURIComponent(sinQuery.slice(idx + marcador.length)).replace(
      /^\/+/,
      "",
    );
  }

  return sinQuery.replace(new RegExp(`^/?${bucket}/`), "").replace(/^\/+/, "");
};

const generarReferencia = (planNombre: string, ciclo: "mensual" | "anual") => {
  const prefijo = planNombre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .substring(0, 3)
    .toUpperCase()
    .padEnd(3, "X");

  const cicloTag = ciclo === "anual" ? "A" : "M";
  const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const sufijo = Array.from(bytes, (b) => alfabeto[b % alfabeto.length]).join(
    "",
  );

  return `SUB-${prefijo}-${cicloTag}-${sufijo}`;
};

const calcularDiasRestantes = (fechaIso: string | null | undefined) => {
  if (!fechaIso) return 0;
  const diffMs = new Date(fechaIso).getTime() - Date.now();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
};

const formatearFecha = (fechaIso: string | null | undefined) => {
  if (!fechaIso) return "—";
  return new Date(fechaIso).toLocaleDateString("es-EC", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const etiquetaEstadoPago = (estado: string) => {
  switch (estado) {
    case "pendiente_pago":
      return {
        texto: "Pendiente de pago",
        clases: "bg-amber-100 text-amber-800",
      };
    case "comprobante_recibido":
      return {
        texto: "Comprobante recibido",
        clases: "bg-blue-100 text-blue-800",
      };
    case "en_revision":
      return {
        texto: "En revisión administrativa",
        clases: "bg-indigo-100 text-indigo-800",
      };
    case "requiere_informacion":
    case "informacion_adicional_requerida":
      return {
        texto: "Información adicional requerida",
        clases: "bg-orange-100 text-orange-800",
      };
    case "confirmado":
      return {
        texto: "Confirmado",
        clases: "bg-emerald-100 text-emerald-800",
      };
    case "rechazado":
      return { texto: "Rechazado", clases: "bg-rose-100 text-rose-700" };
    case "cancelado":
      return { texto: "Cancelado", clases: "bg-slate-200 text-slate-600" };
    default:
      return { texto: estado, clases: "bg-slate-100 text-slate-700" };
  }
};

const etiquetaEstadoSuscripcion = (estado: EstadoSuscripcion) => {
  switch (estado) {
    case "active":
      return { texto: "Activa", clases: "bg-emerald-100 text-emerald-800" };
    case "trialing":
      return {
        texto: "Prueba gratuita",
        clases: "bg-sky-100 text-sky-800",
      };
    case "grace_period":
      return {
        texto: "Período de gracia",
        clases: "bg-amber-100 text-amber-800",
      };
    case "restricted":
      return {
        texto: "Restringida",
        clases: "bg-rose-100 text-rose-800",
      };
    case "canceled":
      return { texto: "Cancelada", clases: "bg-slate-200 text-slate-700" };
  }
};

export default function SuscripcionCheckout({ rol }: SuscripcionCheckoutProps) {
  const router = useRouter();
  const esMedico = rol === "medico";
  const dashboardPath = esMedico ? "/dashboard-medico" : "/dashboard-psicologo";
  const columnaUsuario = esMedico ? "medico_id" : "psicologo_id";

  const [paso, setPaso] = useState<1 | 2 | 3 | 4>(1);
  const [cargando, setCargando] = useState(true);
  const [actualizandoEstado, setActualizandoEstado] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [errorUI, setErrorUI] = useState<string | null>(null);

  const [planes, setPlanes] = useState<Plan[]>([]);
  const [datosBancarios, setDatosBancarios] = useState<DatosBancarios | null>(
    null,
  );
  const [frecuencia, setFrecuencia] = useState<"mensual" | "anual">("mensual");

  const [suscripcionActual, setSuscripcionActual] =
    useState<SuscripcionActual | null>(null);
  const [pagosRecientes, setPagosRecientes] = useState<PagoHistorial[]>([]);
  const [pagoEnProceso, setPagoEnProceso] = useState<PagoHistorial | null>(
    null,
  );
  const [ultimoPagoRechazado, setUltimoPagoRechazado] =
    useState<PagoHistorial | null>(null);

  const [transaccion, setTransaccion] = useState<{
    plan?: Plan;
    ciclo?: "mensual" | "anual";
    referencia?: string;
    desglose?: Desglose;
  }>({});

  const [archivo, setArchivo] = useState<File | null>(null);
  const [copiado, setCopiado] = useState("");

  const cargarPlataforma = useCallback(
    async (estaCancelado?: () => boolean) => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (estaCancelado?.()) return;

        if (!session) {
          router.replace("/login");
          return;
        }

        setErrorUI(null);
        const userId = session.user.id;
        const userEmail = session.user.email || "";

        // 0. Validar rol real en roles_usuarios (con respaldo en tabla de perfil)
        let rolAutorizado = false;
        let rolDetectado: string | null = null;

        if (userEmail) {
          const { data: rolDB } = await supabase
            .from("roles_usuarios")
            .select("rol")
            .eq("correo", userEmail)
            .maybeSingle();

          if (estaCancelado?.()) return;
          rolDetectado = rolDB?.rol?.toLowerCase().trim() || null;
        }

        if (rolDetectado === rol) {
          rolAutorizado = true;
        } else if (rolDetectado === "medico" && !esMedico) {
          router.replace("/dashboard-medico/suscripcion");
          return;
        } else if (rolDetectado === "psicologo" && esMedico) {
          router.replace("/dashboard-psicologo/suscripcion");
          return;
        } else if (rolDetectado === "paciente") {
          router.replace("/");
          return;
        } else {
          // Respaldo solo si no existiera fila en roles_usuarios
          const tablaPerfil = esMedico ? "perfil_medico" : "perfil_psicologo";
          const colPerfil = esMedico ? "medico_id" : "psicologo_id";
          const { data: perfilDB } = await supabase
            .from(tablaPerfil)
            .select(colPerfil)
            .eq(colPerfil, userId)
            .maybeSingle();

          if (estaCancelado?.()) return;

          if (perfilDB) {
            rolAutorizado = true;
          }
        }

        if (!rolAutorizado) {
          router.replace("/");
          return;
        }

        // 1. Cargar solo planes activos ordenados por precio mensual ascendente
        const { data: planesDB, error: errPlanes } = await supabase
          .from("planes")
          .select(
            "id, nombre, descripcion, precio_mensual, precio_anual, caracteristicas, activo",
          )
          .eq("activo", true)
          .order("precio_mensual", { ascending: true });

        if (errPlanes) throw errPlanes;
        if (estaCancelado?.()) return;

        const caracteristicasFallback = esMedico
          ? ["Agenda digital clínica", "Formularios MSP 002"]
          : ["Agenda digital y sala segura", "Gestión de historias clínicas"];

        let planesFormateados: Plan[] = [];
        if (planesDB && planesDB.length > 0) {
          planesFormateados = planesDB.map((p) => ({
            id: p.id,
            nombre: p.nombre,
            descripcion:
              p.descripcion ||
              (esMedico
                ? "Infraestructura médica profesional."
                : "Plan integral para profesionales de la salud."),
            precio_mensual: parsearPrecio(p.precio_mensual),
            precio_anual: parsearPrecio(p.precio_anual),
            caracteristicas: parsearCaracteristicas(
              p.caracteristicas,
              caracteristicasFallback,
            ),
          }));
          setPlanes(planesFormateados);
        } else {
          setPlanes([]);
          setErrorUI(
            "No hay planes activos configurados actualmente. Contacta a soporte.",
          );
        }

        const obtenerNombrePlan = (planId: string) =>
          planesFormateados.find((p) => p.id === planId)?.nombre ||
          "Plan Clinesfera";

        // 2. Consultar suscripción actual del tenant
        const { data: tenantUser } = await supabase
          .from("tenant_users")
          .select("tenant_id")
          .eq("usuario_id", userId)
          .limit(1)
          .maybeSingle();

        if (estaCancelado?.()) return;

        if (tenantUser?.tenant_id) {
          const { data: subDB } = await supabase
            .from("tenant_subscriptions")
            .select("id, plan_id, estado, ciclo_inicio, ciclo_fin, trial_fin")
            .eq("tenant_id", tenantUser.tenant_id)
            .maybeSingle();

          if (estaCancelado?.()) return;

          if (subDB) {
            setSuscripcionActual({
              id: subDB.id,
              plan_id: subDB.plan_id,
              plan_nombre: obtenerNombrePlan(subDB.plan_id),
              estado: subDB.estado as EstadoSuscripcion,
              ciclo_inicio: subDB.ciclo_inicio,
              ciclo_fin: subDB.ciclo_fin,
              trial_fin: subDB.trial_fin,
            });
          } else {
            setSuscripcionActual(null);
          }
        } else {
          setSuscripcionActual(null);
        }

        // 3. Consultar pagos recientes de suscripción del profesional
        const { data: pagosDB, error: errPagos } = await supabase
          .from("pagos")
          .select(
            "id, referencia_unica, entidad_id, ciclo, monto, monto_esperado, estado, comprobante_url, fecha_creacion, fecha_validacion",
          )
          .eq(columnaUsuario, userId)
          .eq("entidad_tipo", "suscripcion")
          .order("fecha_creacion", { ascending: false })
          .limit(5);

        if (estaCancelado?.()) return;

        if (errPagos) {
          console.warn("No se pudo cargar el historial de pagos:", errPagos);
        } else if (pagosDB) {
          const historial: PagoHistorial[] = pagosDB.map((p) => ({
            id: p.id,
            referencia_unica: p.referencia_unica,
            entidad_id: p.entidad_id,
            ciclo: p.ciclo,
            monto: Number(p.monto),
            monto_esperado:
              p.monto_esperado !== null ? Number(p.monto_esperado) : null,
            estado: p.estado,
            comprobante_url: p.comprobante_url || null,
            fecha_creacion: p.fecha_creacion,
            fecha_validacion: p.fecha_validacion,
            plan_nombre: obtenerNombrePlan(p.entidad_id),
          }));

          setPagosRecientes(historial);

          const pendiente =
            historial.find((p) => ESTADOS_PAGO_EN_PROCESO.has(p.estado)) ||
            null;
          setPagoEnProceso(pendiente);

          if (!pendiente && historial[0]?.estado === "rechazado") {
            setUltimoPagoRechazado(historial[0]);
          } else {
            setUltimoPagoRechazado(null);
          }
        }

        // 4. Cargar datos bancarios corporativos desde Supabase (sin exponerlos en el bundle)
        const { data: bancoDB, error: errBanco } = await supabase
          .from("configuracion_pagos_saas")
          .select(
            "banco, tipo_cuenta, cuentas, titular, identificacion, whatsapp",
          )
          .eq("activo", true)
          .order("actualizado_el", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (estaCancelado?.()) return;

        if (errBanco) {
          console.warn(
            "No se pudo cargar la configuración bancaria SaaS:",
            errBanco.message,
          );
          setDatosBancarios(null);
        } else if (bancoDB) {
          setDatosBancarios({
            banco: bancoDB.banco,
            tipo_cuenta: bancoDB.tipo_cuenta,
            cuentas: Array.isArray(bancoDB.cuentas) ? bancoDB.cuentas : [],
            titular: bancoDB.titular,
            identificacion: bancoDB.identificacion,
            whatsapp: bancoDB.whatsapp,
          });
        } else {
          setDatosBancarios(null);
        }
      } catch (err: unknown) {
        if (!estaCancelado?.()) {
          const mensaje = err instanceof Error ? err.message : "Fallo general";
          setErrorUI(`Error cargando plataforma: ${mensaje}`);
        }
      } finally {
        if (!estaCancelado?.()) {
          setCargando(false);
        }
      }
    },
    [router, rol, esMedico, columnaUsuario],
  );

  const actualizarEstadoManual = async () => {
    setActualizandoEstado(true);
    await cargarPlataforma();
    setActualizandoEstado(false);
  };

  useEffect(() => {
    let cancelado = false;

    const inicializar = async () => {
      await cargarPlataforma(() => cancelado);
    };

    void inicializar();

    return () => {
      cancelado = true;
    };
  }, [cargarPlataforma]);

  const copiarTexto = (texto: string, id: string) => {
    navigator.clipboard.writeText(texto);
    setCopiado(id);
    setTimeout(() => setCopiado(""), 3000);
  };

  const manejarSeleccionArchivo = async (e: ChangeEvent<HTMLInputElement>) => {
    const seleccionado = e.target.files ? e.target.files[0] : null;
    if (!seleccionado) {
      setArchivo(null);
      return;
    }

    setErrorUI(null);
    const validacion = await validarArchivoComprobante(seleccionado);
    if (!validacion.valido) {
      setArchivo(null);
      e.target.value = "";
      setErrorUI(validacion.error);
      return;
    }

    setArchivo(seleccionado);
  };

  const verMiComprobante = async (rutaComprobante: string | null) => {
    if (!rutaComprobante) return;
    setErrorUI(null);

    try {
      const rutaRelativa = extraerRutaStorage(
        rutaComprobante,
        "comprobantes_pagos",
      );
      if (!rutaRelativa) {
        throw new Error("No se encontró una ruta válida para el comprobante.");
      }

      const { data, error } = await supabase.storage
        .from("comprobantes_pagos")
        .createSignedUrl(rutaRelativa, 60);

      if (error || !data?.signedUrl) {
        throw new Error(
          error?.message || "No se pudo generar el enlace temporal del recibo.",
        );
      }

      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err: unknown) {
      setErrorUI(
        err instanceof Error ? err.message : "No pudimos abrir tu comprobante.",
      );
    }
  };

  const procesarIntencionDePago = async (plan: Plan) => {
    if (pagoEnProceso) {
      setErrorUI(
        `Ya tienes un pago en proceso (${pagoEnProceso.referencia_unica}). Espera a que finalice su revisión antes de registrar otro.`,
      );
      return;
    }

    setProcesando(true);
    setErrorUI(null);

    try {
      const total =
        frecuencia === "mensual" ? plan.precio_mensual : plan.precio_anual;

      if (total <= 0) {
        setErrorUI(
          "Este plan no requiere transferencia bancaria. Contacta a soporte para activarlo.",
        );
        return;
      }

      if (!datosBancarios || datosBancarios.cuentas.length === 0) {
        setErrorUI(
          "Los datos bancarios de transferencia no están disponibles temporalmente. Intenta recargar o contacta a soporte.",
        );
        return;
      }

      const newRef = generarReferencia(plan.nombre, frecuencia);

      setTransaccion({
        plan,
        ciclo: frecuencia,
        referencia: newRef,
        desglose: { total },
      });

      setPaso(2);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setErrorUI("Error al generar la transacción.");
    } finally {
      setProcesando(false);
    }
  };

  const procesarComprobante = async () => {
    if (!archivo || !transaccion.plan || !transaccion.desglose) return;

    setProcesando(true);
    setErrorUI(null);
    let archivoSubidoPath: string | null = null;

    try {
      // 1. Revalidación estricta del archivo (tamaño, MIME y firma binaria)
      const validacion = await validarArchivoComprobante(archivo);
      if (!validacion.valido) {
        throw new Error(validacion.error);
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) throw new Error("Sesión expirada");

      const userId = session.user.id;

      // 2. Doble verificación contra duplicados antes de subir
      const { data: pagosActivos } = await supabase
        .from("pagos")
        .select("id, referencia_unica")
        .eq(columnaUsuario, userId)
        .eq("entidad_tipo", "suscripcion")
        .in("estado", Array.from(ESTADOS_PAGO_EN_PROCESO))
        .limit(1);

      if (pagosActivos && pagosActivos.length > 0) {
        await cargarPlataforma();
        setPaso(1);
        throw new Error(
          `Ya existe un pago en revisión (${pagosActivos[0].referencia_unica}). No es necesario volver a enviarlo.`,
        );
      }

      // 3. Subir archivo a carpeta privada del usuario con extensión/MIME verificados
      const sufijoRol = esMedico ? "medico" : "psicologo";
      const filePath = `${userId}/suscripcion-${sufijoRol}-${Date.now()}.${validacion.extensionSegura}`;

      const { error: uploadError } = await supabase.storage
        .from("comprobantes_pagos")
        .upload(filePath, archivo, {
          contentType: validacion.mimeSeguro,
          upsert: false,
        });

      if (uploadError)
        throw new Error(`Fallo subiendo archivo: ${uploadError.message}`);

      archivoSubidoPath = filePath;

      // 4. Registrar pago en BD (el trigger fuerza precios y estado reales)
      const payloadPago = {
        [columnaUsuario]: userId,
        referencia_unica: transaccion.referencia,
        entidad_tipo: "suscripcion",
        entidad_id: transaccion.plan.id,
        ciclo: transaccion.ciclo || frecuencia,
        metodo_pago: "bank_transfer",
        monto: transaccion.desglose.total,
        monto_esperado: transaccion.desglose.total,
        estado: "comprobante_recibido",
        comprobante_url: filePath,
      };

      const { error: insertError } = await supabase
        .from("pagos")
        .insert(payloadPago);

      if (insertError) {
        if (insertError.code === "23505") {
          throw new Error(
            "Ya existe un comprobante de suscripción en revisión o una referencia duplicada. Actualiza la página para ver su estado.",
          );
        }
        throw new Error(`Fallo guardando pago: ${insertError.message}`);
      }

      // Persistido correctamente: no limpiar el archivo
      archivoSubidoPath = null;
      setArchivo(null);
      setPaso(4);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: unknown) {
      // Limpieza automática del archivo huérfano si falló el INSERT en pagos
      if (archivoSubidoPath) {
        const { error: removeError } = await supabase.storage
          .from("comprobantes_pagos")
          .remove([archivoSubidoPath]);

        if (removeError) {
          console.warn(
            "No se pudo eliminar el comprobante huérfano en Storage:",
            removeError.message,
          );
        }
      }

      console.error(err);
      setErrorUI(
        err instanceof Error
          ? err.message
          : "No pudimos procesar el comprobante.",
      );
    } finally {
      setProcesando(false);
    }
  };

  if (cargando)
    return (
      <div className="min-h-screen flex justify-center items-center bg-slate-50">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-900 rounded-full animate-spin"></div>
      </div>
    );

  const diasRestantes = suscripcionActual
    ? calcularDiasRestantes(
        suscripcionActual.estado === "trialing" && suscripcionActual.trial_fin
          ? suscripcionActual.trial_fin
          : suscripcionActual.ciclo_fin,
      )
    : 0;

  const suscripcionVigente =
    suscripcionActual?.estado === "active" && diasRestantes > 0;

  const acentoPasoTexto = esMedico ? "text-teal-900" : "text-slate-900";
  const acentoPasoFondo = esMedico ? "bg-teal-900" : "bg-slate-900";

  const maxAhorroAnual = planes.reduce(
    (mejor, plan) => {
      const info = calcularAhorroAnual(plan.precio_mensual, plan.precio_anual);
      if (info.porcentaje > mejor.porcentaje) {
        return {
          porcentaje: info.porcentaje,
          etiquetaMeses: info.etiquetaMeses,
        };
      }
      return mejor;
    },
    { porcentaje: 0, etiquetaMeses: null as string | null },
  );

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6 lg:px-8 font-sans pb-24">
      {errorUI && (
        <div className="max-w-4xl mx-auto mb-6 bg-red-50 border border-red-200 p-4 rounded-xl flex items-center gap-3 animate-in fade-in">
          <svg
            className="w-6 h-6 text-red-600 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <p className="text-sm font-bold text-red-800">{errorUI}</p>
        </div>
      )}

      {/* BLOQUEO POR PAGO EN REVISIÓN */}
      {pagoEnProceso && paso !== 4 ? (
        <div className="max-w-2xl mx-auto animate-in fade-in duration-500 mt-4">
          <div className="bg-white rounded-3xl p-8 md:p-10 border border-slate-200 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <span
                className={`text-xs font-black uppercase tracking-wider px-3 py-1 rounded-full ${etiquetaEstadoPago(pagoEnProceso.estado).clases}`}
              >
                {etiquetaEstadoPago(pagoEnProceso.estado).texto}
              </span>
              <span className="text-xs font-bold text-slate-400">
                Enviado el {formatearFecha(pagoEnProceso.fecha_creacion)}
              </span>
            </div>

            <h1 className="text-2xl md:text-3xl font-black text-slate-900 mb-2">
              Tu comprobante está en revisión
            </h1>
            <p className="text-slate-600 text-sm md:text-base mb-8">
              Ya registramos tu solicitud de suscripción. Para evitar cobros
              duplicados, no es necesario volver a subir un pago mientras
              validamos esta transferencia.
            </p>

            <div className="bg-slate-50 border border-slate-100 rounded-2xl p-5 space-y-3 mb-8">
              <div className="flex justify-between text-sm">
                <span className="text-slate-500 font-medium">Referencia</span>
                <span className="font-mono font-black text-slate-900">
                  {pagoEnProceso.referencia_unica}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500 font-medium">Plan y ciclo</span>
                <span className="font-bold text-slate-900 capitalize">
                  {pagoEnProceso.plan_nombre}
                  {pagoEnProceso.ciclo ? ` · ${pagoEnProceso.ciclo}` : ""}
                </span>
              </div>
              <div className="flex justify-between text-sm border-t border-slate-200/70 pt-3">
                <span className="text-slate-500 font-medium">Monto</span>
                <span className="font-black text-slate-900 text-lg">
                  $
                  {(
                    pagoEnProceso.monto_esperado ?? pagoEnProceso.monto
                  ).toFixed(2)}{" "}
                  USD
                </span>
              </div>
              {pagoEnProceso.comprobante_url && (
                <div className="flex justify-between items-center text-sm border-t border-slate-200/70 pt-3">
                  <span className="text-slate-500 font-medium">
                    Comprobante adjunto
                  </span>
                  <button
                    onClick={() =>
                      verMiComprobante(pagoEnProceso.comprobante_url)
                    }
                    className="text-xs font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 px-3 py-1.5 rounded-lg transition-colors"
                  >
                    Ver comprobante enviado
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={actualizarEstadoManual}
                disabled={actualizandoEstado}
                className="flex-1 bg-slate-900 hover:bg-slate-800 text-white font-bold py-3.5 px-5 rounded-xl transition-colors disabled:opacity-50"
              >
                {actualizandoEstado ? "Consultando..." : "Actualizar estado"}
              </button>
              {datosBancarios?.whatsapp && (
                <a
                  href={`https://wa.me/${datosBancarios.whatsapp}?text=${encodeURIComponent(
                    `Hola, quiero consultar el estado de mi pago de suscripción Clinesfera con referencia ${pagoEnProceso.referencia_unica}.`,
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3.5 px-5 rounded-xl text-center transition-colors"
                >
                  Consultar por WhatsApp
                </a>
              )}
            </div>

            <button
              onClick={() => router.push(dashboardPath)}
              className="w-full mt-3 text-sm font-bold text-slate-500 hover:text-slate-900 py-2.5 transition-colors"
            >
              ← Volver a mi Panel
            </button>
          </div>
        </div>
      ) : (
        <>
          {paso < 4 && (
            <div className="max-w-5xl mx-auto mb-10">
              <div className="flex md:hidden items-center text-sm font-bold text-slate-500 mb-2">
                Paso {paso} de 3 <span className="mx-2">•</span>{" "}
                {paso === 1
                  ? "Plan"
                  : paso === 2
                    ? "Transferencia"
                    : "Comprobante"}
              </div>
              <div className="hidden md:flex items-center justify-center gap-4">
                {[
                  "Selección de Plan",
                  "Transferencia Bancaria",
                  "Carga de Comprobante",
                ].map((title, i) => {
                  const num = i + 1;
                  const activo = paso >= num;
                  return (
                    <div key={num} className="flex items-center gap-4">
                      <div
                        className={`flex items-center gap-2 ${activo ? acentoPasoTexto : "text-slate-400"}`}
                      >
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black ${activo ? `${acentoPasoFondo} text-white` : "bg-slate-200"}`}
                        >
                          {num}
                        </div>
                        <span className="font-bold text-sm tracking-wide">
                          {title}
                        </span>
                      </div>
                      {num < 3 && (
                        <div
                          className={`w-12 h-px ${paso > num ? acentoPasoFondo : "bg-slate-200"}`}
                        ></div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {paso === 1 && (
            <div className="max-w-5xl mx-auto animate-in fade-in duration-500">
              <div className="text-center mb-8">
                <h1 className="text-3xl md:text-4xl font-black text-slate-900 tracking-tight mb-3">
                  {esMedico ? "Clinesfera Médico" : "Suscripción Clinesfera"}
                </h1>
                <p className="text-slate-500 font-medium">
                  {esMedico
                    ? "Infraestructura clínica y financiera para doctores y especialistas."
                    : "Infraestructura clínica y financiera para profesionales de la salud."}
                </p>
              </div>

              {/* BANNER DE SUSCRIPCIÓN ACTUAL */}
              {suscripcionActual && (
                <div className="mb-6 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="text-xs font-black uppercase tracking-wider text-slate-400">
                        Tu suscripción actual
                      </span>
                      <span
                        className={`text-[11px] font-black uppercase px-2.5 py-0.5 rounded-full ${etiquetaEstadoSuscripcion(suscripcionActual.estado).clases}`}
                      >
                        {
                          etiquetaEstadoSuscripcion(suscripcionActual.estado)
                            .texto
                        }
                      </span>
                    </div>
                    <p className="text-lg font-black text-slate-900">
                      Plan {suscripcionActual.plan_nombre}
                    </p>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">
                      {suscripcionVigente
                        ? `Vigente hasta el ${formatearFecha(suscripcionActual.ciclo_fin)} (${diasRestantes} ${diasRestantes === 1 ? "día restante" : "días restantes"}). Si renuevas ahora, los nuevos días se suman sobre tu vencimiento.`
                        : suscripcionActual.estado === "trialing"
                          ? `Período de prueba vigente hasta el ${formatearFecha(suscripcionActual.trial_fin || suscripcionActual.ciclo_fin)} (${diasRestantes} ${diasRestantes === 1 ? "día" : "días"}).`
                          : `Último vencimiento registrado: ${formatearFecha(suscripcionActual.ciclo_fin)}. Elige un plan para reactivar tu acceso completo.`}
                    </p>
                  </div>
                  <button
                    onClick={() => router.push(dashboardPath)}
                    className="shrink-0 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 px-4 py-2.5 rounded-xl transition-colors"
                  >
                    Ir a mi Panel
                  </button>
                </div>
              )}

              {/* ALERTA DE ÚLTIMO COMPROBANTE RECHAZADO */}
              {ultimoPagoRechazado && (
                <div className="mb-8 bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-sm text-rose-900">
                    <p className="font-black">
                      Tu último comprobante (
                      {ultimoPagoRechazado.referencia_unica}) fue rechazado
                    </p>
                    <p className="text-xs text-rose-700 mt-0.5">
                      Verifica que el monto y la referencia coincidan en tu
                      transferencia y selecciona nuevamente tu plan para subir
                      un comprobante legible.
                    </p>
                  </div>
                  {datosBancarios?.whatsapp && (
                    <a
                      href={`https://wa.me/${datosBancarios.whatsapp}?text=${encodeURIComponent(
                        `Hola, mi comprobante con referencia ${ultimoPagoRechazado.referencia_unica} fue rechazado y necesito ayuda.`,
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-xs font-bold bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 px-3.5 py-2 rounded-lg text-center"
                    >
                      Ayuda por WhatsApp
                    </a>
                  )}
                </div>
              )}

              <div className="flex justify-center mb-10">
                <div className="bg-slate-200/50 p-1.5 rounded-xl flex items-center gap-1">
                  <button
                    onClick={() => setFrecuencia("mensual")}
                    className={`px-6 py-2.5 rounded-lg text-sm font-bold transition-all ${frecuencia === "mensual" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
                  >
                    Pago Mensual
                  </button>
                  <button
                    onClick={() => setFrecuencia("anual")}
                    className={`px-6 py-2.5 rounded-lg text-sm font-bold transition-all flex items-center gap-2 ${frecuencia === "anual" ? "bg-slate-900 text-white shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
                  >
                    Plan Anual{" "}
                    {maxAhorroAnual.porcentaje > 0 && (
                      <span
                        className={`text-[10px] px-2.5 py-0.5 rounded-full uppercase tracking-widest ${frecuencia === "anual" ? "bg-emerald-500/20 text-emerald-400" : "bg-emerald-500/20 text-emerald-600"}`}
                      >
                        {maxAhorroAnual.etiquetaMeses
                          ? `Ahorras ${maxAhorroAnual.etiquetaMeses}`
                          : `Ahorras ${maxAhorroAnual.porcentaje}%`}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {planes.map((plan) => {
                  const destacado =
                    plan.nombre.toLowerCase().includes("élite") ||
                    plan.nombre.toLowerCase().includes("elite");
                  const esPlanActual =
                    suscripcionVigente &&
                    suscripcionActual?.plan_id === plan.id;

                  const ahorro = calcularAhorroAnual(
                    plan.precio_mensual,
                    plan.precio_anual,
                  );
                  const precioMostrar =
                    frecuencia === "mensual"
                      ? plan.precio_mensual
                      : plan.precio_anual;

                  const tarjetaClases = destacado
                    ? esMedico
                      ? "bg-teal-900 border-teal-800 shadow-2xl text-white md:-translate-y-2"
                      : "bg-slate-900 border-slate-800 shadow-2xl text-white md:-translate-y-2"
                    : "bg-white border-slate-200 shadow-sm";

                  const botonClases = destacado
                    ? esMedico
                      ? "bg-white text-teal-900 hover:bg-teal-50"
                      : "bg-white text-slate-900 hover:bg-slate-100"
                    : esMedico
                      ? "bg-teal-900 text-white hover:bg-teal-800"
                      : "bg-slate-900 text-white hover:bg-slate-800";

                  return (
                    <div
                      key={plan.id}
                      className={`rounded-3xl p-8 border transition-all duration-300 relative flex flex-col ${tarjetaClases}`}
                    >
                      <div className="flex flex-wrap gap-2 mb-6">
                        {destacado && (
                          <div
                            className={`inline-block bg-white text-[10px] font-black uppercase tracking-widest py-1 px-3 rounded-full ${esMedico ? "text-teal-900" : "text-slate-900"}`}
                          >
                            Recomendado
                          </div>
                        )}
                        {esPlanActual && (
                          <div className="inline-block bg-emerald-500 text-white text-[10px] font-black uppercase tracking-widest py-1 px-3 rounded-full">
                            Tu plan actual
                          </div>
                        )}
                      </div>

                      <h3
                        className={`text-2xl font-black mb-1 ${destacado ? "text-white" : "text-slate-900"}`}
                      >
                        {plan.nombre}
                      </h3>
                      <p
                        className={`text-sm mb-6 min-h-[40px ${destacado ? (esMedico ? "text-teal-100" : "text-slate-400") : "text-slate-500"}`}
                      >
                        {plan.descripcion}
                      </p>

                      <div className="mb-8 flex flex-col">
                        {frecuencia === "anual" && ahorro.tieneAhorro && (
                          <span
                            className={`text-sm font-bold line-through mb-1 ${destacado ? (esMedico ? "text-teal-300" : "text-slate-500") : "text-slate-400"}`}
                          >
                            ${ahorro.totalSinDescuento.toFixed(2)} / año
                          </span>
                        )}
                        <div className="flex items-end">
                          {precioMostrar === 0 ? (
                            <span className="text-4xl font-black">Gratis</span>
                          ) : (
                            <>
                              <span className="text-sm font-bold mb-1 mr-1">
                                $
                              </span>
                              <span className="text-4xl font-black">
                                {precioMostrar.toFixed(2)}
                              </span>
                              <span
                                className={`text-sm font-bold ml-1 mb-1 ${destacado ? (esMedico ? "text-teal-200" : "text-slate-400") : "text-slate-400"}`}
                              >
                                / {frecuencia}
                              </span>
                            </>
                          )}
                        </div>
                        {frecuencia === "anual" && ahorro.tieneAhorro && (
                          <span
                            className={`text-[11px] font-black uppercase tracking-wider mt-2 ${destacado ? "text-emerald-400" : "text-emerald-600"}`}
                          >
                            {ahorro.etiquetaMeses
                              ? `Ahorras ${ahorro.porcentaje}% · ${ahorro.etiquetaMeses}`
                              : `Ahorras ${ahorro.porcentaje}% ($${ahorro.ahorroDolares.toFixed(2)} / año)`}
                          </span>
                        )}
                      </div>

                      <ul className="space-y-4 flex-1 mb-8">
                        {plan.caracteristicas.map((c, idx) => (
                          <li
                            key={idx}
                            className={`flex items-start gap-3 text-sm font-medium leading-snug ${destacado ? (esMedico ? "text-teal-50" : "text-slate-300") : "text-slate-600"}`}
                          >
                            <svg
                              className={`w-5 h-5 shrink-0 ${destacado ? "text-emerald-400" : esMedico ? "text-teal-500" : "text-emerald-500"}`}
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2.5}
                                d="M5 13l4 4L19 7"
                              />
                            </svg>
                            {c}
                          </li>
                        ))}
                      </ul>

                      <button
                        disabled={procesando}
                        onClick={() => procesarIntencionDePago(plan)}
                        className={`w-full py-4 px-6 font-black rounded-xl transition-all disabled:opacity-50 flex justify-center items-center gap-2 mt-auto ${botonClases}`}
                      >
                        {procesando ? (
                          <div
                            className={`w-5 h-5 border-2 border-t-transparent rounded-full animate-spin ${destacado ? (esMedico ? "border-teal-900" : "border-slate-900") : "border-white"}`}
                          ></div>
                        ) : esPlanActual ? (
                          "Renovar este Plan"
                        ) : suscripcionVigente ? (
                          "Cambiar a este Plan"
                        ) : (
                          "Elegir este Plan"
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* HISTORIAL RECIENTE DE PAGOS */}
              {pagosRecientes.length > 0 && (
                <div className="mt-12 bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                    <h2 className="text-sm font-black uppercase tracking-wider text-slate-700">
                      Historial reciente de suscripciones
                    </h2>
                    <button
                      onClick={actualizarEstadoManual}
                      disabled={actualizandoEstado}
                      className="text-xs font-bold text-slate-500 hover:text-slate-900"
                    >
                      {actualizandoEstado ? "Actualizando..." : "Actualizar"}
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-100 text-[11px] uppercase text-slate-400 font-black">
                          <th className="py-3 px-6">Fecha</th>
                          <th className="py-3 px-6">Referencia</th>
                          <th className="py-3 px-6">Plan / Ciclo</th>
                          <th className="py-3 px-6">Monto</th>
                          <th className="py-3 px-6">Comprobante</th>
                          <th className="py-3 px-6 text-right">Estado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagosRecientes.map((pago) => {
                          const badge = etiquetaEstadoPago(pago.estado);
                          return (
                            <tr key={pago.id}>
                              <td className="py-3.5 px-6 text-slate-600 font-medium">
                                {formatearFecha(pago.fecha_creacion)}
                              </td>
                              <td className="py-3.5 px-6 font-mono font-bold text-slate-900 text-xs">
                                {pago.referencia_unica}
                              </td>
                              <td className="py-3.5 px-6 text-slate-700 font-semibold capitalize">
                                {pago.plan_nombre}
                                {pago.ciclo ? ` · ${pago.ciclo}` : ""}
                              </td>
                              <td className="py-3.5 px-6 font-bold text-slate-900">
                                $
                                {(pago.monto_esperado ?? pago.monto).toFixed(2)}
                              </td>
                              <td className="py-3.5 px-6">
                                {pago.comprobante_url ? (
                                  <button
                                    onClick={() =>
                                      verMiComprobante(pago.comprobante_url)
                                    }
                                    className="text-xs font-bold text-indigo-700 hover:text-indigo-900 underline underline-offset-2"
                                  >
                                    Ver recibo
                                  </button>
                                ) : (
                                  <span className="text-xs text-slate-400">
                                    —
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-6 text-right">
                                <span
                                  className={`text-[11px] font-black px-2.5 py-1 rounded-full ${badge.clases}`}
                                >
                                  {badge.texto}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {(paso === 2 || paso === 3) &&
            transaccion.desglose &&
            datosBancarios && (
              <div className="max-w-6xl mx-auto flex flex-col-reverse lg:flex-row gap-8 animate-in slide-in-from-right-8 duration-500 mt-8">
                <div className="flex-1 space-y-6">
                  <div className="bg-slate-100/50 border border-slate-200 rounded-2xl p-4 flex gap-4 text-sm text-slate-600">
                    <svg
                      className="w-5 h-5 shrink-0 text-slate-400"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                      />
                    </svg>
                    <p>
                      Realiza la transferencia con la referencia exacta y sube
                      tu comprobante. Nuestro equipo validará el pago y activará
                      tu plan tras la verificación administrativa.
                    </p>
                  </div>

                  {paso === 2 ? (
                    <div className="bg-white rounded-3xl p-6 md:p-8 border border-slate-200 shadow-sm">
                      <div className="flex justify-between items-center mb-6">
                        <h2 className="text-xl font-black text-slate-900">
                          Datos de Transferencia
                        </h2>
                        <button
                          onClick={() => setPaso(1)}
                          className="text-sm font-bold text-slate-500 hover:text-slate-900"
                        >
                          ← Cambiar Plan
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-y-6 gap-x-8 mb-8">
                        <div>
                          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                            Entidad Bancaria
                          </p>
                          <p className="font-bold text-slate-900 text-lg">
                            {datosBancarios.banco}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                            Titular de la Cuenta
                          </p>
                          <p className="font-bold text-slate-900 text-lg">
                            {datosBancarios.titular}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                            Identificación (Cédula)
                          </p>
                          <p className="font-bold text-slate-900 text-lg">
                            {datosBancarios.identificacion}
                          </p>
                        </div>

                        <div className="md:col-span-2 mt-2 space-y-4">
                          {datosBancarios.cuentas.map((cta, index) => (
                            <div
                              key={cta}
                              className="bg-slate-50 p-4 rounded-xl border border-slate-100 flex flex-col sm:flex-row justify-between sm:items-center gap-4"
                            >
                              <div>
                                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                                  Opción {index + 1}: Cuenta de{" "}
                                  {datosBancarios.tipo_cuenta}
                                </p>
                                <p className="font-mono font-black text-xl md:text-2xl text-slate-900 tracking-widest">
                                  {cta}
                                </p>
                              </div>
                              <button
                                onClick={() => copiarTexto(cta, `cta${index}`)}
                                className="shrink-0 text-slate-600 hover:text-slate-900 font-bold text-sm bg-white border border-slate-200 px-4 py-2 rounded-lg shadow-sm"
                              >
                                {copiado === `cta${index}`
                                  ? "Copiado ✓"
                                  : "Copiar"}
                              </button>
                            </div>
                          ))}
                        </div>

                        <div
                          className={`md:col-span-2 p-4 rounded-xl flex flex-col sm:flex-row justify-between sm:items-center gap-4 mt-2 border ${
                            esMedico
                              ? "bg-teal-50 border-teal-100"
                              : "bg-indigo-50 border-indigo-100"
                          }`}
                        >
                          <div>
                            <p
                              className={`text-xs font-bold uppercase tracking-wider mb-1 ${esMedico ? "text-teal-600" : "text-indigo-500"}`}
                            >
                              Referencia (Concepto) Requerida
                            </p>
                            <p
                              className={`font-mono font-black text-lg ${esMedico ? "text-teal-900" : "text-indigo-900"}`}
                            >
                              {transaccion.referencia}
                            </p>
                          </div>
                          <button
                            onClick={() =>
                              copiarTexto(transaccion.referencia!, "ref")
                            }
                            className={`shrink-0 font-bold text-sm bg-white px-4 py-2 rounded-lg shadow-sm border ${
                              esMedico
                                ? "text-teal-700 hover:text-teal-900 border-teal-200"
                                : "text-indigo-700 hover:text-indigo-900 border-indigo-200"
                            }`}
                          >
                            {copiado === "ref" ? "Copiado ✓" : "Copiar"}
                          </button>
                        </div>
                      </div>
                      <div className="border-t border-slate-100 pt-6">
                        <button
                          onClick={() => setPaso(3)}
                          className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-4 rounded-xl shadow-md transition-colors text-lg"
                        >
                          Continuar a Carga de Comprobante →
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white rounded-3xl p-6 md:p-8 border border-slate-200 shadow-sm animate-in slide-in-from-right-4 duration-300">
                      <div className="flex justify-between items-center mb-6">
                        <h2 className="text-xl font-black text-slate-900">
                          Validación de Transferencia
                        </h2>
                        <button
                          onClick={() => setPaso(2)}
                          className="text-sm font-bold text-slate-500 hover:text-slate-900"
                        >
                          ← Volver a Datos
                        </button>
                      </div>
                      <div className="border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 transition-colors rounded-2xl p-8 mb-6 relative group flex flex-col items-center justify-center min-h-[250px">
                        <input
                          type="file"
                          accept=".pdf,application/pdf,.jpg,.jpeg,image/jpeg,.png,image/png"
                          onChange={manejarSeleccionArchivo}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        />
                        <svg
                          className="w-8 h-8 text-slate-400 mb-3 group-hover:text-slate-600 transition-colors"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                          />
                        </svg>
                        {archivo ? (
                          <div className="text-center">
                            <p className="font-bold text-slate-900">
                              Comprobante verificado
                            </p>
                            <p className="text-xs font-bold text-emerald-600 mt-1">
                              ✓ {archivo.name} •{" "}
                              {(archivo.size / 1024 / 1024).toFixed(2)} MB
                            </p>
                            <p className="text-[11px] text-slate-400 mt-2">
                              Haz clic aquí si deseas reemplazar el archivo
                            </p>
                          </div>
                        ) : (
                          <div className="text-center">
                            <p className="font-bold text-slate-700">
                              Arrastra o haz clic para subir el comprobante
                            </p>
                            <p className="text-xs text-slate-500 mt-1">
                              Soporta PDF, JPG, PNG (Max. 5MB)
                            </p>
                          </div>
                        )}
                      </div>
                      <button
                        onClick={procesarComprobante}
                        disabled={!archivo || procesando}
                        className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black py-4 rounded-xl shadow-md transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {procesando ? (
                          <>
                            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>{" "}
                            Validando archivo...
                          </>
                        ) : (
                          "Enviar a Revisión Administrativa"
                        )}
                      </button>
                    </div>
                  )}
                </div>

                <div className="lg:w-80 shrink-0">
                  <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm sticky top-6">
                    <h3 className="font-black text-slate-900 mb-4 text-sm uppercase tracking-widest">
                      Resumen de Cargo
                    </h3>
                    <div className="space-y-3 mb-6">
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-slate-500 font-medium">Plan</span>
                        <span className="font-bold text-slate-900">
                          {transaccion.plan?.nombre}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-sm border-b border-slate-100 pb-3">
                        <span className="text-slate-500 font-medium">
                          Ciclo
                        </span>
                        <span className="font-bold text-slate-900 capitalize">
                          {transaccion.ciclo || frecuencia}
                        </span>
                      </div>
                    </div>
                    <div className="flex justify-between items-center mb-6">
                      <span className="font-black text-slate-900">
                        Total a Pagar
                      </span>
                      <span className="text-3xl font-black text-slate-900">
                        ${transaccion.desglose.total.toFixed(2)}
                      </span>
                    </div>
                    <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                        Referencia Asignada
                      </p>
                      <p className="font-mono text-sm font-black text-slate-900">
                        {transaccion.referencia}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

          {paso === 4 && (
            <div className="max-w-2xl mx-auto animate-in slide-in-from-bottom-8 duration-700 mt-10">
              <div className="bg-white rounded-3xl p-8 md:p-12 border border-slate-200 shadow-sm text-center">
                <div className="w-20 h-20 bg-slate-50 text-emerald-500 rounded-full flex items-center justify-center mx-auto mb-6 border border-slate-100">
                  <svg
                    className="w-10 h-10"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={3}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </div>
                <h2 className="text-2xl font-black text-slate-900 mb-3">
                  Comprobante recibido correctamente
                </h2>
                <p className="text-slate-500 font-medium mb-8">
                  Tu archivo fue registrado con referencia{" "}
                  <span className="font-mono font-bold text-slate-800">
                    {transaccion.referencia}
                  </span>
                  . Te notificaremos en cuanto el plan esté activado.
                </p>
                <button
                  onClick={() => router.push(dashboardPath)}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-bold py-3 px-8 rounded-xl transition-colors shadow-sm"
                >
                  Volver a mi Panel
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
