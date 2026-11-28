import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import type { UserRole } from "../lib/theme";

const SUPERADMIN_EMAIL = "pinedaesteban535@gmail.com";

export interface AuthContextValue {
  session: Session | null;
  user: User | null;
  role: UserRole | null;
  roleColumn: "medico_id" | "psicologo_id";
  isSuperAdmin: boolean;
  tenantId: string | null;
  estadoVerificacion: string | null;
  nombreUsuario: string;
  isReady: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function normalizarRol(raw: string | null | undefined): UserRole {
  const limpio = (raw || "").toLowerCase().trim();
  if (
    limpio === "medico" ||
    limpio === "psicologo" ||
    limpio === "secretaria" ||
    limpio === "paciente"
  ) {
    return limpio;
  }
  return "paciente";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [estadoVerificacion, setEstadoVerificacion] = useState<string | null>(
    null,
  );
  const [nombreUsuario, setNombreUsuario] = useState("Usuario");
  const [isReady, setIsReady] = useState(false);

  const cargarPerfilUsuario = useCallback(
    async (activeSession: Session | null) => {
      if (!activeSession?.user) {
        setRole(null);
        setTenantId(null);
        setEstadoVerificacion(null);
        setNombreUsuario("Usuario");
        setIsReady(true);
        return;
      }

      const userId = activeSession.user.id;
      const email = activeSession.user.email || "";

      try {
        // 1. Obtener rol y nombre desde roles_usuarios (fallback a user_metadata)
        const { data: rolRow } = await supabase
          .from("roles_usuarios")
          .select("rol, nombre")
          .eq("correo", email)
          .maybeSingle();

        const rolDetectado = normalizarRol(
          rolRow?.rol || (activeSession.user.user_metadata?.rol as string),
        );
        setRole(rolDetectado);

        let nombreBase =
          rolRow?.nombre ||
          (activeSession.user.user_metadata?.nombre as string) ||
          email.split("@")[0] ||
          "Usuario";

        // 2. Obtener tenant_id si existe
        const { data: tenantRow } = await supabase
          .from("tenant_users")
          .select("tenant_id")
          .eq("usuario_id", userId)
          .maybeSingle();
        setTenantId(tenantRow?.tenant_id || null);

        // 3. Cargar estado de verificación y nombre real para profesionales
        if (rolDetectado === "medico") {
          const { data: perfilMed } = await supabase
            .from("perfil_medico")
            .select("nombres, apellidos, estado_verificacion")
            .eq("medico_id", userId)
            .maybeSingle();

          if (perfilMed) {
            setEstadoVerificacion(perfilMed.estado_verificacion || "pendiente");
            const full =
              `${perfilMed.nombres || ""} ${perfilMed.apellidos || ""}`.trim();
            if (full) nombreBase = full;
          } else {
            setEstadoVerificacion("pendiente");
          }
        } else if (rolDetectado === "psicologo") {
          const { data: perfilPsi } = await supabase
            .from("perfil_psicologo")
            .select("nombres, apellidos, estado_verificacion")
            .eq("psicologo_id", userId)
            .maybeSingle();

          if (perfilPsi) {
            setEstadoVerificacion(perfilPsi.estado_verificacion || "pendiente");
            const full =
              `${perfilPsi.nombres || ""} ${perfilPsi.apellidos || ""}`.trim();
            if (full) nombreBase = full;
          } else {
            setEstadoVerificacion("pendiente");
          }
        } else {
          setEstadoVerificacion("aprobado");
        }

        setNombreUsuario(nombreBase);
      } catch (error) {
        console.error("[AuthContext] Error cargando perfil:", error);
      } finally {
        setIsReady(true);
      }
    },
    [],
  );

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      if (!mounted) return;
      setSession(initialSession);
      cargarPerfilUsuario(initialSession);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      cargarPerfilUsuario(nextSession);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [cargarPerfilUsuario]);

  const refreshProfile = useCallback(async () => {
    await cargarPerfilUsuario(session);
  }, [cargarPerfilUsuario, session]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const isSuperAdmin =
    (session?.user?.email || "").toLowerCase() === SUPERADMIN_EMAIL;

  const roleColumn: "medico_id" | "psicologo_id" =
    role === "medico" ? "medico_id" : "psicologo_id";

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        role,
        roleColumn,
        isSuperAdmin,
        tenantId,
        estadoVerificacion,
        nombreUsuario,
        isReady,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth debe utilizarse dentro de un AuthProvider");
  }
  return ctx;
}
