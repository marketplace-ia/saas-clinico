"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";

export type TipoTitular = "medico" | "psicologo";

export interface EquipoAdminContextValue {
  cargando: boolean;
  errorAcceso: string | null;
  usuarioId: string | null;
  usuarioCorreo: string | null;
  nombreMiembro: string;
  estadoCuenta: "activo" | "inactivo" | null;
  tipoTitular: TipoTitular | null;
  titularId: string | null;
  columnaTitular: "medico_id" | "psicologo_id" | null;
  nombreTitular: string;
  especialidadTitular: string | null;
  tenantId: string | null;
  recargarContexto: () => Promise<void>;
}

const EquipoAdminContext = createContext<EquipoAdminContextValue>({
  cargando: true,
  errorAcceso: null,
  usuarioId: null,
  usuarioCorreo: null,
  nombreMiembro: "",
  estadoCuenta: null,
  tipoTitular: null,
  titularId: null,
  columnaTitular: null,
  nombreTitular: "",
  especialidadTitular: null,
  tenantId: null,
  recargarContexto: async () => {},
});

export function EquipoAdminProvider({ children }: { children: ReactNode }) {
  const router = useRouter();

  const [state, setState] = useState<
    Omit<EquipoAdminContextValue, "recargarContexto">
  >({
    cargando: true,
    errorAcceso: null,
    usuarioId: null,
    usuarioCorreo: null,
    nombreMiembro: "",
    estadoCuenta: null,
    tipoTitular: null,
    titularId: null,
    columnaTitular: null,
    nombreTitular: "",
    especialidadTitular: null,
    tenantId: null,
  });

  const cargarContexto = useCallback(
    async (estaCancelado?: () => boolean) => {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (estaCancelado?.()) return;

        if (sessionError || !session?.user) {
          router.replace("/login-personal");
          return;
        }

        const uid = session.user.id;
        const correo = (session.user.email || "").toLowerCase();

        // 1. Validar rol maestro
        const { data: rolData } = await supabase
          .from("roles_usuarios")
          .select("rol")
          .eq("correo", correo)
          .maybeSingle();

        if (estaCancelado?.()) return;

        const rolActual = rolData?.rol?.toLowerCase().trim() || "";

        if (rolActual === "medico") {
          router.replace("/dashboard-medico");
          return;
        }
        if (rolActual === "psicologo") {
          router.replace("/dashboard-psicologo");
          return;
        }
        if (
          rolActual !== "equipo_administrativo" &&
          rolActual !== "secretaria"
        ) {
          router.replace("/login-personal");
          return;
        }

        // 2. Cargar vínculo 1-a-1 del miembro administrativo
        const { data: perfil, error: errPerfil } = await supabase
          .from("perfil_secretaria")
          .select("id, nombre, correo, medico_id, psicologo_id, estado")
          .eq("id", uid)
          .maybeSingle();

        if (estaCancelado?.()) return;

        if (errPerfil) {
          throw new Error(
            `Error consultando perfil administrativo: ${errPerfil.message}`,
          );
        }

        if (!perfil) {
          router.replace("/activacion-administracion");
          return;
        }

        if (perfil.estado !== "activo") {
          setState({
            cargando: false,
            errorAcceso:
              "Tu acceso al Equipo Administrativo está desactivado por el profesional titular. Comunícate con tu consultorio para reactivarlo.",
            usuarioId: uid,
            usuarioCorreo: correo,
            nombreMiembro: perfil.nombre || correo,
            estadoCuenta: "inactivo",
            tipoTitular: null,
            titularId: null,
            columnaTitular: null,
            nombreTitular: "",
            especialidadTitular: null,
            tenantId: null,
          });
          return;
        }

        const tieneMedico = Boolean(perfil.medico_id);
        const tienePsicologo = Boolean(perfil.psicologo_id);

        if (tieneMedico === tienePsicologo) {
          setState({
            cargando: false,
            errorAcceso:
              "Tu cuenta no tiene un único profesional titular asignado correctamente. Solicita al especialista o soporte revisar la vinculación.",
            usuarioId: uid,
            usuarioCorreo: correo,
            nombreMiembro: perfil.nombre || correo,
            estadoCuenta: "activo",
            tipoTitular: null,
            titularId: null,
            columnaTitular: null,
            nombreTitular: "",
            especialidadTitular: null,
            tenantId: null,
          });
          return;
        }

        const tipoTitular: TipoTitular = tieneMedico ? "medico" : "psicologo";
        const titularId: string = (
          tieneMedico ? perfil.medico_id : perfil.psicologo_id
        ) as string;
        const columnaTitular: "medico_id" | "psicologo_id" = tieneMedico
          ? "medico_id"
          : "psicologo_id";

        // 3. Cargar nombre del titular y tenant asociado
        const tablaTitular = tieneMedico ? "perfil_medico" : "perfil_psicologo";
        const [resTitular, resTenant] = await Promise.all([
          supabase
            .from(tablaTitular)
            .select("nombres, apellidos, especialidad")
            .eq(columnaTitular, titularId)
            .maybeSingle(),
          supabase
            .from("tenant_users")
            .select("tenant_id")
            .eq("usuario_id", uid)
            .limit(1)
            .maybeSingle(),
        ]);

        if (estaCancelado?.()) return;

        const prefijo = tieneMedico ? "Dr./Dra." : "Psic.";
        const nombreCompletoTitular = resTitular.data?.nombres
          ? `${prefijo} ${resTitular.data.nombres} ${resTitular.data.apellidos || ""}`.trim()
          : tieneMedico
            ? "Médico Titular"
            : "Psicólogo Titular";

        setState({
          cargando: false,
          errorAcceso: null,
          usuarioId: uid,
          usuarioCorreo: correo,
          nombreMiembro: perfil.nombre || correo,
          estadoCuenta: "activo",
          tipoTitular,
          titularId,
          columnaTitular,
          nombreTitular: nombreCompletoTitular,
          especialidadTitular: resTitular.data?.especialidad || null,
          tenantId: resTenant.data?.tenant_id || null,
        });
      } catch (err: unknown) {
        if (!estaCancelado?.()) {
          setState((prev) => ({
            ...prev,
            cargando: false,
            errorAcceso:
              err instanceof Error
                ? err.message
                : "No se pudo validar tu sesión administrativa.",
          }));
        }
      }
    },
    [router],
  );

  useEffect(() => {
    let cancelado = false;

    const iniciar = async () => {
      await cargarContexto(() => cancelado);
    };

    void iniciar();

    return () => {
      cancelado = true;
    };
  }, [cargarContexto]);

  return (
    <EquipoAdminContext.Provider
      value={{
        ...state,
        recargarContexto: async () => {
          await cargarContexto();
        },
      }}
    >
      {children}
    </EquipoAdminContext.Provider>
  );
}

export function useEquipoAdmin() {
  return useContext(EquipoAdminContext);
}
