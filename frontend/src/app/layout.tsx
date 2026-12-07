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
    canonical: "./",
  },
  icons: {
    icon: [
      { url: "/logo-clinesfera.png", type: "image/png", sizes: "192x192" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    shortcut: "/favicon.ico",
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  openGraph: {
    title: "Clinesfera - Plataforma de Salud y Bienestar",
    description:
      "Plataforma integral de salud y bienestar para médicos, psicólogos y profesionales de la salud.",
    siteName: "Clinesfera",
    url: "https://www.clinesfera.app",
    type: "website",
    locale: "es_EC",
    images: [
      {
        url: "/logo-clinesfera.png",
        width: 192,
        height: 192,
        alt: "Logo de Clinesfera",
      },
    ],
  },
  verification: {
    google: [
      "S2tlFha2s4yvLYydturB4Kuv_CJc60hTgn1nwbdi_AI",
      "5uyxlxgr80gRltv_ReeD292RSym6gmyG4E8O1jflk5A",
    ],
  },
};

const structuredDataJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      name: "Clinesfera",
      url: "https://www.clinesfera.app",
    },
    {
      "@type": "Organization",
      name: "Clinesfera",
      url: "https://www.clinesfera.app",
      logo: {
        "@type": "ImageObject",
        url: "https://www.clinesfera.app/logo-clinesfera.png",
        width: 192,
        height: 192,
      },
    },
  ],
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
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(structuredDataJsonLd),
          }}
        />
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
