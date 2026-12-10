import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/dashboard-psicologo",
        "/dashboard-medico",
        "/dashboard-paciente",
        "/dashboard-administracion",
        "/dashboard-secretaria",
        "/activacion-administracion",
        "/admin",
        "/registro/verificacion",
        "/login-personal",
        "/acceso-personal",
        "/api/",
      ],
    },
    sitemap: "https://www.clinesfera.app/sitemap.xml",
    host: "https://www.clinesfera.app",
  };
}
