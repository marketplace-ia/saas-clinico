export type UserRole = "psicologo" | "medico" | "paciente" | "secretaria";

export const COLORS = {
  background: "#f8fafc",
  surface: "#ffffff",
  surfaceMuted: "#f1f5f9",
  border: "#e2e8f0",
  textPrimary: "#0f172a",
  textSecondary: "#475569",
  textMuted: "#94a3b8",
  success: "#10b981",
  warning: "#f59e0b",
  danger: "#ef4444",
};

export function getRoleAccent(role: UserRole | null): string {
  switch (role) {
    case "medico":
      return "#0d9488"; // Teal clínico
    case "psicologo":
      return "#4f46e5"; // Índigo Clinesfera
    case "secretaria":
      return "#0284c7"; // Azul operativo
    case "paciente":
      return "#7c3aed"; // Violeta bienestar
    default:
      return "#4f46e5";
  }
}
