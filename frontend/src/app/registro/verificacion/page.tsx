"use client";

import { useState, useEffect, ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../../../lib/supabase";

type RolProfesional = "medico" | "psicologo";

const MAX_TAMANO_BYTES = 5 * 1024 * 1024; // 5 MB
const TIPOS_PERMITIDOS = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);
const EXTENSIONES_PERMITIDAS = new Set(["pdf", "jpg", "jpeg", "png"]);

export default function SubirVerificacionPage() {
  const router = useRouter();

  const [cargandoPerfil, setCargandoPerfil] = useState(true);
  const [rolProfesional, setRolProfesional] = useState<RolProfesional | null>(
    null,
  );
  const [yaEnviado, setYaEnviado] = useState(false);

  const [nombres, setNombres] = useState("");
  const [apellidos, setApellidos] = useState("");
  const [cedula, setCedula] = useState("");
  const [registroSenescyt, setRegistroSenescyt] = useState("");
  const [codigoMsp, setCodigoMsp] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);

  const [subiendo, setSubiendo] = useState(false);
  const [errorUI, setErrorUI] = useState("");
  const [exitoUI, setExitoUI] = useState("");

  useEffect(() => {
    let cancelado = false;

    const detectarRolYEstado = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (cancelado) return;

        if (!session?.user) {
          router.replace("/login-personal");
          return;
        }

        const userId = session.user.id;
        const correo = (session.user.email || "").toLowerCase();

        // 1. Detectar rol real (médico vs psicólogo)
        const { data: rolDB } = await supabase
          .from("roles_usuarios")
          .select("rol")
          .eq("correo", correo)
          .maybeSingle();

        if (cancelado) return;

        const rolTexto = (rolDB?.rol || "").toLowerCase().trim();
        let rolDetectado: RolProfesional | null = null;

        if (rolTexto === "medico") {
          rolDetectado = "medico";
        } else if (rolTexto === "psicologo") {
          rolDetectado = "psicologo";
        } else {
          const [{ data: pm }, { data: pp }] = await Promise.all([
            supabase
              .from("perfil_medico")
              .select("medico_id")
              .eq("medico_id", userId)
              .maybeSingle(),
            supabase
              .from("perfil_psicologo")
              .select("psicologo_id")
              .eq("psicologo_id", userId)
              .maybeSingle(),
          ]);

          if (cancelado) return;
          if (pm) rolDetectado = "medico";
          else if (pp) rolDetectado = "psicologo";
        }

        if (!rolDetectado) {
          router.replace("/");
          return;
        }

        setRolProfesional(rolDetectado);

        // 2. Precargar perfil según tabla real
        if (rolDetectado === "medico") {
          const { data: perfil } = await supabase
            .from("perfil_medico")
            .select(
              "nombres, apellidos, registro_senescyt, codigo_msp, url_documento, estado_verificacion",
            )
            .eq("medico_id", userId)
            .maybeSingle();

          if (cancelado) return;

          if (perfil) {
            if (perfil.nombres) setNombres(perfil.nombres);
            if (perfil.apellidos) setApellidos(perfil.apellidos);
            if (perfil.registro_senescyt)
              setRegistroSenescyt(perfil.registro_senescyt);
            if (perfil.codigo_msp) setCodigoMsp(perfil.codigo_msp);

            if (perfil.estado_verificacion === "aprobado") {
              router.replace("/dashboard-medico");
              return;
            }

            if (
              perfil.url_documento &&
              perfil.estado_verificacion === "pendiente"
            ) {
              setYaEnviado(true);
            }
          }
        } else {
          const { data: perfil } = await supabase
            .from("perfil_psicologo")
            .select(
              "nombres, apellidos, cedula, url_documento, estado_verificacion",
            )
            .eq("psicologo_id", userId)
            .maybeSingle();

          if (cancelado) return;

          if (perfil) {
            if (perfil.nombres) setNombres(perfil.nombres);
            if (perfil.apellidos) setApellidos(perfil.apellidos);
            if (perfil.cedula) setCedula(perfil.cedula);

            if (perfil.estado_verificacion === "aprobado") {
              router.replace("/dashboard-psicologo");
              return;
            }

            if (
              perfil.url_documento &&
              perfil.estado_verificacion === "pendiente"
            ) {
              setYaEnviado(true);
            }
          }
        }
      } catch (err: unknown) {
        if (!cancelado) {
          setErrorUI(
            err instanceof Error
              ? err.message
              : "No se pudo verificar tu sesión.",
          );
        }
      } finally {
        if (!cancelado) setCargandoPerfil(false);
      }
    };

    void detectarRolYEstado();

    return () => {
      cancelado = true;
    };
  }, [router]);

  const manejarSeleccionArchivo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setErrorUI("");

    if (!file) {
      setArchivo(null);
      return;
    }

    if (file.size > MAX_TAMANO_BYTES) {
      setArchivo(null);
      e.target.value = "";
      setErrorUI(
        `El documento supera el límite de 5 MB (pesa ${(file.size / 1024 / 1024).toFixed(2)} MB).`,
      );
      return;
    }

    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (
      !EXTENSIONES_PERMITIDAS.has(ext) ||
      (file.type && !TIPOS_PERMITIDOS.has(file.type.toLowerCase()))
    ) {
      setArchivo(null);
      e.target.value = "";
      setErrorUI("Formato no permitido. Sube únicamente PNG, JPG o PDF.");
      return;
    }

    setArchivo(file);
  };

  const manejarSubida = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rolProfesional) return;

    const esMedico = rolProfesional === "medico";
    const nombresLimpios = nombres.trim().toUpperCase();
    const apellidosLimpios = apellidos.trim().toUpperCase();
    const cedulaLimpia = cedula.trim();
    const senescytLimpio = registroSenescyt.trim();
    const mspLimpio = codigoMsp.trim();

    if (
      !nombresLimpios ||
      !apellidosLimpios ||
      !archivo ||
      (esMedico ? !senescytLimpio : !cedulaLimpia)
    ) {
      setErrorUI(
        "Protocolo de seguridad: Es obligatorio completar sus datos profesionales y adjuntar el documento de respaldo.",
      );
      return;
    }

    setSubiendo(true);
    setErrorUI("");
    setExitoUI("");

    let archivoSubido: string | null = null;

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user) {
        throw new Error("Debe autenticarse en el sistema para continuar.");
      }

      const userId = session.user.id;
      const dashboardDestino = esMedico
        ? "/dashboard-medico"
        : "/dashboard-psicologo";

      const ext = (archivo.name.split(".").pop() || "pdf").toLowerCase();
      const fileName = `${userId}-${rolProfesional}-${Date.now()}.${ext}`;

      // 1. Subir archivo al bucket documentos_verificacion
      const { error: uploadError } = await supabase.storage
        .from("documentos_verificacion")
        .upload(fileName, archivo, {
          contentType: archivo.type || undefined,
          upsert: false,
        });

      if (uploadError) throw uploadError;
      archivoSubido = fileName;

      const {
        data: { publicUrl },
      } = supabase.storage
        .from("documentos_verificacion")
        .getPublicUrl(fileName);

      // 2. Guardar en la tabla correcta con sus columnas exactas
      if (esMedico) {
        const { data: existente, error: errCheck } = await supabase
          .from("perfil_medico")
          .select("medico_id")
          .eq("medico_id", userId)
          .maybeSingle();

        if (errCheck) throw errCheck;

        const ahoraIso = new Date().toISOString();
        const datosMedico = {
          nombres: nombresLimpios,
          apellidos: apellidosLimpios,
          registro_senescyt: senescytLimpio,
          codigo_msp: mspLimpio || null,
          url_documento: publicUrl,
          estado_verificacion: "pendiente",
          updated_at: ahoraIso,
        };

        const { error: dbError } = existente
          ? await supabase
              .from("perfil_medico")
              .update(datosMedico)
              .eq("medico_id", userId)
          : await supabase.from("perfil_medico").insert({
              medico_id: userId,
              ...datosMedico,
              created_at: ahoraIso,
            });

        if (dbError) throw dbError;
      } else {
        const { data: existente, error: errCheck } = await supabase
          .from("perfil_psicologo")
          .select("psicologo_id")
          .eq("psicologo_id", userId)
          .maybeSingle();

        if (errCheck) throw errCheck;

        const datosPsicologo = {
          nombres: nombresLimpios,
          apellidos: apellidosLimpios,
          cedula: cedulaLimpia,
          url_documento: publicUrl,
          estado_verificacion: "pendiente",
        };

        const { error: dbError } = existente
          ? await supabase
              .from("perfil_psicologo")
              .update(datosPsicologo)
              .eq("psicologo_id", userId)
          : await supabase.from("perfil_psicologo").insert({
              psicologo_id: userId,
              ...datosPsicologo,
            });

        if (dbError) throw dbError;
      }

      // Éxito confirmado: no borrar archivo en Storage
      archivoSubido = null;
      setArchivo(null);
      setYaEnviado(true);
      setExitoUI(
        "Documentación subida y registrada correctamente. Tu perfil pasó a auditoría administrativa; te redirigiremos a tu panel en unos segundos.",
      );

      setTimeout(() => {
        window.location.href = dashboardDestino;
      }, 2000);
    } catch (error) {
      if (archivoSubido) {
        await supabase.storage
          .from("documentos_verificacion")
          .remove([archivoSubido]);
      }

      console.error("Error completo:", error);
      const err = error as { message?: string; error_description?: string };
      const mensajeReal =
        err?.message || err?.error_description || "Fallo de conexión segura.";
      setErrorUI(`Excepción del sistema: ${mensajeReal}`);
    } finally {
      setSubiendo(false);
    }
  };

  if (cargandoPerfil) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-slate-200 border-t-slate-900 rounded-full animate-spin" />
      </div>
    );
  }

  const esMedico = rolProfesional === "medico";
  const dashboardDestino = esMedico
    ? "/dashboard-medico"
    : "/dashboard-psicologo";

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8 font-sans">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center">
          <div
            className={`w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg ${
              esMedico ? "bg-teal-900" : "bg-slate-900"
            }`}
          >
            <svg
              className="w-8 h-8 text-white"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
        </div>
        <h2 className="mt-6 text-center text-3xl font-black text-slate-900">
          {esMedico ? "Validación de Título Médico" : "Autenticación de Perfil"}
        </h2>
        <p className="mt-3 text-center text-sm text-slate-600 font-medium px-4 leading-relaxed">
          {esMedico
            ? "Valide su registro profesional (SENESCYT / MSP) para activar su consultorio médico digital."
            : "Valide su registro profesional para certificar su perfil clínico."}
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-4 shadow-xl shadow-slate-200/50 sm:rounded-3xl sm:px-10 border border-slate-100">
          {yaEnviado ? (
            <div className="text-center space-y-5 py-4">
              <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto border border-emerald-200">
                <svg
                  className="w-8 h-8"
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
              </div>
              <h3 className="text-xl font-black text-slate-900">
                Documentación Recibida
              </h3>
              <p className="text-sm text-slate-600 font-medium leading-relaxed">
                {exitoUI ||
                  "Tu título SENESCYT ya fue enviado y se encuentra en auditoría administrativa. Te notificaremos apenas sea aprobado."}
              </p>
              <button
                type="button"
                onClick={() => {
                  window.location.href = dashboardDestino;
                }}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3 px-4 rounded-xl transition-colors"
              >
                Ir a mi Panel
              </button>
            </div>
          ) : (
            <form className="space-y-5" onSubmit={manejarSubida}>
              <div>
                <label
                  htmlFor="nombres"
                  className="block text-sm font-bold text-slate-700"
                >
                  Nombres
                </label>
                <div className="mt-1.5">
                  <input
                    id="nombres"
                    type="text"
                    required
                    value={nombres}
                    onChange={(e) => setNombres(e.target.value)}
                    className="appearance-none block w-full px-4 py-3 border border-slate-300 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 font-medium uppercase text-slate-900"
                    placeholder="Ej: JUAN CARLOS"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="apellidos"
                  className="block text-sm font-bold text-slate-700"
                >
                  Apellidos
                </label>
                <div className="mt-1.5">
                  <input
                    id="apellidos"
                    type="text"
                    required
                    value={apellidos}
                    onChange={(e) => setApellidos(e.target.value)}
                    className="appearance-none block w-full px-4 py-3 border border-slate-300 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 font-medium uppercase text-slate-900"
                    placeholder="Ej: PÉREZ LÓPEZ"
                  />
                </div>
              </div>

              {esMedico ? (
                <>
                  <div>
                    <label
                      htmlFor="senescyt"
                      className="block text-sm font-bold text-slate-700"
                    >
                      Número de Registro SENESCYT
                    </label>
                    <div className="mt-1.5">
                      <input
                        id="senescyt"
                        type="text"
                        required
                        value={registroSenescyt}
                        onChange={(e) => setRegistroSenescyt(e.target.value)}
                        className="appearance-none block w-full px-4 py-3 border border-slate-300 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-900 focus:border-teal-900 font-medium text-slate-900"
                        placeholder="Ej: 1005-2023-2567890"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="msp"
                      className="block text-sm font-bold text-slate-700"
                    >
                      Código MSP / ACESS{" "}
                      <span className="text-slate-400 font-normal">
                        (Opcional)
                      </span>
                    </label>
                    <div className="mt-1.5">
                      <input
                        id="msp"
                        type="text"
                        value={codigoMsp}
                        onChange={(e) => setCodigoMsp(e.target.value)}
                        className="appearance-none block w-full px-4 py-3 border border-slate-300 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-900 focus:border-teal-900 font-medium text-slate-900"
                        placeholder="Ej: MSP-12345"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <label
                    htmlFor="cedula"
                    className="block text-sm font-bold text-slate-700"
                  >
                    Número de Identificación (Cédula)
                  </label>
                  <div className="mt-1.5">
                    <input
                      id="cedula"
                      type="text"
                      required
                      value={cedula}
                      onChange={(e) => setCedula(e.target.value)}
                      className="appearance-none block w-full px-4 py-3 border border-slate-300 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 font-medium text-slate-900"
                      placeholder="Ej: 1700000000"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  Documento de Respaldo (SENESCYT)
                </label>
                <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-slate-300 border-dashed rounded-xl hover:bg-slate-50 transition-colors">
                  <div className="space-y-1 text-center">
                    <svg
                      className="mx-auto h-12 w-12 text-slate-400"
                      stroke="currentColor"
                      fill="none"
                      viewBox="0 0 48 48"
                    >
                      <path
                        d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <div className="flex text-sm text-slate-600 justify-center">
                      <label
                        htmlFor="file-upload"
                        className="relative cursor-pointer bg-white rounded-md font-bold text-slate-900 hover:text-indigo-600 focus-within:outline-none transition-colors"
                      >
                        <span>Cargar documento certificado</span>
                        <input
                          id="file-upload"
                          type="file"
                          className="sr-only"
                          accept="image/png, image/jpeg, application/pdf"
                          onChange={manejarSeleccionArchivo}
                        />
                      </label>
                    </div>
                    <p className="text-xs text-slate-500 font-medium">
                      PNG, JPG o PDF (Max. 5MB)
                    </p>
                    {archivo && (
                      <p className="text-sm font-bold text-emerald-600 mt-2 bg-emerald-50 py-1 px-3 rounded-full inline-block">
                        ✓ Archivo adjunto: {archivo.name}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {errorUI && (
                <div className="p-4 rounded-xl text-sm font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  {errorUI}
                </div>
              )}

              <div>
                <button
                  type="submit"
                  disabled={subiendo}
                  className={`w-full flex justify-center py-3 px-4 border border-transparent rounded-xl shadow-sm text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-offset-2 transition-all disabled:opacity-50 ${
                    esMedico
                      ? "bg-teal-900 hover:bg-teal-800 focus:ring-teal-900"
                      : "bg-slate-900 hover:bg-slate-800 focus:ring-slate-900"
                  }`}
                >
                  {subiendo
                    ? "Transmitiendo credenciales..."
                    : "Autenticar y Enviar Documentación"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
