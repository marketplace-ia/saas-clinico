"use client";

import { useState, useEffect, useRef } from "react";
import { supabase } from "../../lib/supabase";

interface ConfiguracionFacturacionSRIProps {
  rol: "medico" | "psicologo";
}

interface PerfilTributario {
  ruc: string;
  razon_social: string;
  nombre_comercial: string;
  direccion_matriz: string;
  obligado_contabilidad: boolean;
  regimen_tributario: "GENERAL" | "RIMPE_EMPRENDEDOR" | "RIMPE_NEGOCIO_POPULAR";
}

interface ConfigFacturacion {
  establecimiento: string;
  punto_emision: string;
  secuencial_actual: number;
  estado_firma: string;
  fecha_caducidad_firma: string | null;
  ambiente: "testing" | "production";
  proveedor_nombre: string;
  estado_conexion: string;
}

const CORREOS_DEMO = new Set([
  "demo@clinesfera.com",
  "demo-medico@clinesfera.com",
]);

export default function ConfiguracionFacturacionSRI({
  rol,
}: ConfiguracionFacturacionSRIProps) {
  const esMedico = rol === "medico";
  const tablaTributario = esMedico
    ? "perfil_tributario_medico"
    : "perfil_tributario_psicologo";
  const tablaConfig = esMedico
    ? "configuracion_facturacion_medico"
    : "configuracion_facturacion_psicologo";
  const colTitular = esMedico ? "medico_id" : "psicologo_id";

  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [esCuentaDemo, setEsCuentaDemo] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [userUUID, setUserUUID] = useState("");

  const [archivoFirma, setArchivoFirma] = useState<File | null>(null);
  const [passwordFirma, setPasswordFirma] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tributario, setTributario] = useState<PerfilTributario>({
    ruc: "",
    razon_social: "",
    nombre_comercial: "",
    direccion_matriz: "",
    obligado_contabilidad: false,
    regimen_tributario: "GENERAL",
  });

  const [configuracion, setConfiguracion] = useState<ConfigFacturacion>({
    establecimiento: "001",
    punto_emision: "001",
    secuencial_actual: 0,
    estado_firma: "pendiente",
    fecha_caducidad_firma: null,
    ambiente: "testing",
    proveedor_nombre: "Conexión Nativa Clinesfera",
    estado_conexion: "desconectado",
  });

  useEffect(() => {
    let montado = true;

    const inicializarTributos = async () => {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) throw sessionError;
        if (!session?.user?.id) return;

        const currentUserId = session.user.id;
        const correoLower = (session.user.email || "").toLowerCase();

        if (montado) {
          setUserUUID(currentUserId);
          setEsCuentaDemo(CORREOS_DEMO.has(correoLower));
        }

        const [
          { data: tribData, error: tribError },
          { data: confData, error: confError },
        ] = await Promise.all([
          supabase
            .from(tablaTributario)
            .select("*")
            .eq(colTitular, currentUserId)
            .maybeSingle(),
          supabase
            .from(tablaConfig)
            .select("*")
            .eq(colTitular, currentUserId)
            .maybeSingle(),
        ]);

        if (tribError) {
          console.error("Error leyendo perfil tributario:", tribError);
        }
        if (confError) {
          console.error("Error leyendo configuración SRI:", confError);
        }

        if (montado && tribData) {
          setTributario({
            ruc: tribData.ruc ?? "",
            razon_social: tribData.razon_social ?? "",
            nombre_comercial: tribData.nombre_comercial ?? "",
            direccion_matriz: tribData.direccion_matriz ?? "",
            obligado_contabilidad: Boolean(tribData.obligado_contabilidad),
            regimen_tributario:
              tribData.regimen_tributario === "RIMPE_EMPRENDEDOR" ||
              tribData.regimen_tributario === "RIMPE_NEGOCIO_POPULAR"
                ? tribData.regimen_tributario
                : "GENERAL",
          });
        }

        if (montado && confData) {
          setConfiguracion({
            establecimiento: confData.establecimiento ?? "001",
            punto_emision: confData.punto_emision ?? "001",
            secuencial_actual: Number(confData.secuencial_actual ?? 0),
            estado_firma: confData.estado_firma ?? "pendiente",
            fecha_caducidad_firma: confData.fecha_caducidad_firma ?? null,
            ambiente:
              confData.ambiente === "production" ? "production" : "testing",
            proveedor_nombre:
              confData.proveedor_nombre ?? "Conexión Nativa Clinesfera",
            estado_conexion: confData.estado_conexion ?? "desconectado",
          });
        }
      } catch (error) {
        console.error("Error cargando perfil tributario:", error);
        if (montado) {
          setErrorMsg(
            "No se pudo cargar tu configuración SRI. Recarga la página e intenta nuevamente.",
          );
        }
      } finally {
        if (montado) setCargando(false);
      }
    };

    inicializarTributos();

    return () => {
      montado = false;
    };
  }, [tablaTributario, tablaConfig, colTitular]);

  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setMensaje("");

    if (esCuentaDemo) {
      setErrorMsg(
        "El Tour Interactivo es de solo lectura. Crea tu cuenta profesional para configurar tu facturación SRI.",
      );
      return;
    }

    const rucLimpio = tributario.ruc.replace(/\D/g, "");
    if (!/^(0[1-9]|1[0-9]|2[0-4]|30)\d{8}(?!000)\d{3}$/.test(rucLimpio)) {
      setErrorMsg("Ingresa un RUC ecuatoriano válido de 13 dígitos.");
      return;
    }

    if (!/^\d{3}$/.test(configuracion.establecimiento)) {
      setErrorMsg("El código de Establecimiento debe tener 3 dígitos (ej. 001).");
      return;
    }

    if (!/^\d{3}$/.test(configuracion.punto_emision)) {
      setErrorMsg("El Punto de Emisión debe tener 3 dígitos (ej. 001).");
      return;
    }

    if (archivoFirma && !passwordFirma.trim()) {
      setErrorMsg(
        "Debes ingresar la contraseña de tu archivo de firma electrónica (.p12 / .pfx).",
      );
      return;
    }

    setGuardando(true);

    try {
      if (!userUUID) throw new Error("Sesión inválida.");

      const {
        data: { session },
      } = await supabase.auth.getSession();

      const tributarioNormalizado: PerfilTributario = {
        ...tributario,
        ruc: rucLimpio,
        razon_social: tributario.razon_social.trim().toUpperCase(),
        nombre_comercial: tributario.nombre_comercial.trim().toUpperCase(),
        direccion_matriz: tributario.direccion_matriz.trim().toUpperCase(),
      };

      const formData = new FormData();
      formData.append("rol", rol);
      formData.append("tributario", JSON.stringify(tributarioNormalizado));
      formData.append("configuracion", JSON.stringify(configuracion));

      if (archivoFirma) {
        formData.append("firma", archivoFirma);
        formData.append("passwordFirma", passwordFirma);
      }

      const res = await fetch("/api/billing/sri", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Fallo en la sincronización segura.");
      }

      setTributario(tributarioNormalizado);
      if (data.configuracion) {
        setConfiguracion(data.configuracion);
      }

      setMensaje(
        data.message ||
          "Identidad tributaria y firma almacenadas en Bóveda Segura.",
      );

      if (archivoFirma) {
        setPasswordFirma("");
        setArchivoFirma(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    } catch (error: unknown) {
      setErrorMsg(
        error instanceof Error ? error.message : "Error desconocido al guardar.",
      );
    } finally {
      setGuardando(false);
    }
  };

  const accentFocus = esMedico
    ? "focus:ring-teal-500"
    : "focus:ring-indigo-500";
  const accentText = esMedico ? "text-teal-600" : "text-indigo-600";
  const accentBadge = esMedico ? "text-teal-400" : "text-indigo-400";
  const accentBtnHover = esMedico ? "hover:bg-teal-600" : "hover:bg-indigo-600";
  const accentSpinner = esMedico
    ? "border-teal-200 border-t-teal-600"
    : "border-indigo-200 border-t-indigo-600";

  const proximoSecuencial = String(
    Math.max(0, configuracion.secuencial_actual) + 1,
  ).padStart(9, "0");

  if (cargando) {
    return (
      <div className="p-10 flex justify-center">
        <div
          className={`w-8 h-8 border-4 ${accentSpinner} rounded-full animate-spin`}
        ></div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-10 w-full font-sans animate-in fade-in duration-500 max-w-6xl mx-auto pb-20">
      <div className="mb-10">
        <h1 className="text-3xl font-black text-slate-900 mb-2">
          Configuración SRI (Conexión Nativa)
        </h1>
        <p className="text-slate-500 font-medium text-lg max-w-3xl">
          Emite facturas electrónicas directamente ante el SRI de Ecuador sin
          intermediarios. Tu firma electrónica (.p12) se valida y encripta con
          AES-256-GCM en bóveda privada.
        </p>
      </div>

      {esCuentaDemo && (
        <div className="mb-8 bg-amber-50 text-amber-800 p-4 rounded-xl font-bold border border-amber-200">
          Modo Tour Interactivo activo: puedes explorar el formulario, pero el
          guardado de datos fiscales y firmas .p12 está deshabilitado en cuentas
          demo.
        </div>
      )}

      {mensaje && (
        <div className="mb-8 bg-emerald-50 text-emerald-700 p-4 rounded-xl font-bold flex items-center gap-3 border border-emerald-200 shadow-sm">
          <svg
            className="w-6 h-6 shrink-0"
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
          <span>{mensaje}</span>
        </div>
      )}

      {errorMsg && (
        <div className="mb-8 bg-rose-50 text-rose-700 p-4 rounded-xl font-bold border border-rose-200 shadow-sm">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2 space-y-6">
          <form
            onSubmit={handleGuardar}
            className="bg-white rounded-3xl p-8 border border-slate-200 shadow-sm space-y-6"
          >
            <h2 className="font-black text-slate-900 text-xl flex items-center gap-2 mb-4 border-b border-slate-100 pb-4">
              <svg
                className={`w-5 h-5 ${accentText}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                />
              </svg>
              Identidad Tributaria Oficial
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  RUC (13 dígitos)
                </label>
                <input
                  required
                  type="text"
                  inputMode="numeric"
                  maxLength={13}
                  value={tributario.ruc}
                  onChange={(e) =>
                    setTributario({
                      ...tributario,
                      ruc: e.target.value.replace(/\D/g, "").slice(0, 13),
                    })
                  }
                  placeholder="Ej. 1700000000001"
                  className={`w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 focus:ring-2 ${accentFocus} outline-none font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Razón Social (exacta del RUC)
                </label>
                <input
                  required
                  type="text"
                  value={tributario.razon_social}
                  onChange={(e) =>
                    setTributario({
                      ...tributario,
                      razon_social: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="APELLIDOS Y NOMBRES"
                  className={`w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 focus:ring-2 ${accentFocus} outline-none uppercase`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Nombre Comercial (opcional)
                </label>
                <input
                  type="text"
                  value={tributario.nombre_comercial}
                  onChange={(e) =>
                    setTributario({
                      ...tributario,
                      nombre_comercial: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="Ej. CONSULTORIO CLINESFERA"
                  className={`w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 focus:ring-2 ${accentFocus} outline-none uppercase`}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Obligado a llevar contabilidad
                </label>
                <select
                  value={tributario.obligado_contabilidad ? "SI" : "NO"}
                  onChange={(e) =>
                    setTributario({
                      ...tributario,
                      obligado_contabilidad: e.target.value === "SI",
                    })
                  }
                  className={`w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-700 focus:ring-2 ${accentFocus} outline-none`}
                >
                  <option value="NO">NO</option>
                  <option value="SI">SÍ</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Régimen Tributario SRI
                </label>
                <select
                  value={tributario.regimen_tributario}
                  onChange={(e) =>
                    setTributario({
                      ...tributario,
                      regimen_tributario: e.target
                        .value as PerfilTributario["regimen_tributario"],
                    })
                  }
                  className={`w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-700 focus:ring-2 ${accentFocus} outline-none`}
                >
                  <option value="GENERAL">Régimen General</option>
                  <option value="RIMPE_EMPRENDEDOR">
                    Contribuyente Régimen RIMPE - Emprendedor
                  </option>
                  <option value="RIMPE_NEGOCIO_POPULAR">
                    Contribuyente Negocio Popular - Régimen RIMPE
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Ambiente SRI
                </label>
                <select
                  value={configuracion.ambiente}
                  onChange={(e) =>
                    setConfiguracion({
                      ...configuracion,
                      ambiente: e.target.value as "testing" | "production",
                    })
                  }
                  className={`w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-700 focus:ring-2 ${accentFocus} outline-none`}
                >
                  <option value="testing">Pruebas SRI (Certificación)</option>
                  <option value="production">Producción SRI (Validez Legal)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                Dirección Matriz (registrada en el SRI)
              </label>
              <input
                required
                type="text"
                value={tributario.direccion_matriz}
                onChange={(e) =>
                  setTributario({
                    ...tributario,
                    direccion_matriz: e.target.value.toUpperCase(),
                  })
                }
                placeholder="CALLE PRINCIPAL Y SECUNDARIA, CIUDAD"
                className={`w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 focus:ring-2 ${accentFocus} outline-none uppercase`}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Establecimiento
                </label>
                <input
                  required
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  value={configuracion.establecimiento}
                  onChange={(e) =>
                    setConfiguracion({
                      ...configuracion,
                      establecimiento: e.target.value
                        .replace(/\D/g, "")
                        .slice(0, 3),
                    })
                  }
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 outline-none font-mono"
                  placeholder="001"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Punto Emisión
                </label>
                <input
                  required
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  value={configuracion.punto_emision}
                  onChange={(e) =>
                    setConfiguracion({
                      ...configuracion,
                      punto_emision: e.target.value
                        .replace(/\D/g, "")
                        .slice(0, 3),
                    })
                  }
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 outline-none font-mono"
                  placeholder="001"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Último Secuencial
                </label>
                <input
                  required
                  type="number"
                  min={0}
                  value={configuracion.secuencial_actual}
                  onChange={(e) =>
                    setConfiguracion({
                      ...configuracion,
                      secuencial_actual: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 outline-none font-mono"
                />
              </div>
            </div>

            <h2 className="font-black text-slate-900 text-xl flex items-center gap-2 mb-4 mt-8 border-b border-slate-100 pb-4">
              <svg
                className="w-5 h-5 text-emerald-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                />
              </svg>
              Bóveda de Firma Electrónica (.p12 / .pfx)
            </h2>

            <div className="bg-emerald-50 border border-emerald-100 p-6 rounded-2xl">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs font-bold text-emerald-700 uppercase tracking-wider mb-2">
                    Archivo (.p12 / .pfx)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".p12,.pfx"
                    onChange={(e) =>
                      setArchivoFirma(e.target.files ? e.target.files[0] : null)
                    }
                    className="w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-bold file:bg-emerald-600 file:text-white hover:file:bg-emerald-700 cursor-pointer"
                  />
                  <p className="text-[11px] text-emerald-700 font-medium mt-2">
                    {configuracion.estado_firma === "activa"
                      ? "Ya tienes una firma activa. Sube un archivo solo si deseas renovarla."
                      : "Sube el archivo .p12 emitido por Security Data, BCE, Registro Civil o Uanataca."}
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-bold text-emerald-700 uppercase tracking-wider mb-2">
                    Contraseña de la firma
                  </label>
                  <input
                    type="password"
                    required={Boolean(archivoFirma)}
                    value={passwordFirma}
                    onChange={(e) => setPasswordFirma(e.target.value)}
                    disabled={!archivoFirma}
                    placeholder={
                      archivoFirma
                        ? "Ingresa la contraseña del .p12"
                        : "Selecciona un archivo primero"
                    }
                    className="w-full px-4 py-3 rounded-xl border border-emerald-200 bg-white font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none disabled:bg-slate-50 disabled:text-slate-400"
                  />
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-slate-100">
              <button
                type="submit"
                disabled={guardando || esCuentaDemo}
                className={`w-full bg-slate-900 ${accentBtnHover} text-white font-black py-4 rounded-xl shadow-md transition-all disabled:opacity-50 flex items-center justify-center gap-2`}
              >
                {guardando ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  "Validar, Encriptar y Guardar Cambios"
                )}
              </button>
            </div>
          </form>
        </div>

        <div className="space-y-6">
          <div className="bg-slate-900 rounded-3xl p-6 border border-slate-800 shadow-xl">
            <h3 className="font-black text-white text-sm uppercase tracking-wider mb-6">
              Estado de Emisión SRI
            </h3>

            <div className="space-y-4">
              <div className="flex justify-between items-center border-b border-slate-700 pb-3">
                <span className="text-xs font-bold text-slate-400 uppercase">
                  Firma Digital
                </span>
                {configuracion.estado_firma === "activa" ? (
                  <span className="text-xs font-black bg-emerald-500/20 text-emerald-400 px-2.5 py-1 rounded-md uppercase">
                    ACTIVA
                  </span>
                ) : (
                  <span className="text-xs font-black bg-amber-500/20 text-amber-400 px-2.5 py-1 rounded-md uppercase">
                    PENDIENTE
                  </span>
                )}
              </div>

              <div className="flex justify-between items-center border-b border-slate-700 pb-3">
                <span className="text-xs font-bold text-slate-400 uppercase">
                  Caducidad Firma
                </span>
                <span className="text-xs font-black text-white font-mono">
                  {configuracion.fecha_caducidad_firma || "Sin registrar"}
                </span>
              </div>

              <div className="flex justify-between items-center border-b border-slate-700 pb-3">
                <span className="text-xs font-bold text-slate-400 uppercase">
                  Ambiente
                </span>
                <span
                  className={`text-xs font-black px-2.5 py-1 rounded-md uppercase ${
                    configuracion.ambiente === "production"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-sky-500/20 text-sky-300"
                  }`}
                >
                  {configuracion.ambiente === "production"
                    ? "PRODUCCIÓN"
                    : "PRUEBAS"}
                </span>
              </div>

              <div className="flex justify-between items-center border-b border-slate-700 pb-3">
                <span className="text-xs font-bold text-slate-400 uppercase">
                  Próxima Factura
                </span>
                <span className="text-xs font-black text-white font-mono">
                  {configuracion.establecimiento}-{configuracion.punto_emision}-
                  {proximoSecuencial}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-slate-400 uppercase">
                  Motor de Envío
                </span>
                <span className={`text-xs font-black ${accentBadge} uppercase`}>
                  {configuracion.proveedor_nombre}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
