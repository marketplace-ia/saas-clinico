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
        "/registro/verificacion",
        "/api/",
      ],
    },
    sitemap: "https://www.clinesfera.app/sitemap.xml",
    host: "https://www.clinesfera.app",
  };
}
