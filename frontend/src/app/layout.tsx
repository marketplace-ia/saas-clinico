import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "../context/LanguageContext";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.clinesfera.app"),
  title: {
    default: "Clinesfera - Plataforma de Salud y Bienestar",
    template: "%s | Clinesfera",
  },
  description:
    "Plataforma integral de salud y bienestar para médicos, psicólogos y profesionales de la salud. Gestión clínica, agendamiento, expedientes y facturación.",
  applicationName: "Clinesfera",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "Clinesfera - Plataforma de Salud y Bienestar",
    description:
      "Plataforma integral de salud y bienestar para médicos, psicólogos y profesionales de la salud.",
    siteName: "Clinesfera",
    url: "https://www.clinesfera.app",
    type: "website",
    locale: "es_EC",
  },
  verification: {
    google: [
      "S2tlFha2s4yvLYydturB4Kuv_CJc60hTgn1nwbdi_AI",
      "5uyxlxgr80gRltv_ReeD292RSym6gmyG4E8O1jflk5A",
    ],
  },
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Clinesfera",
  url: "https://www.clinesfera.app",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
