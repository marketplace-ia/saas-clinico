"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import { useState } from "react";
import { AssistantProvider } from "../../lib/assistant/ChatContext";
import AssistantWidget from "../components/AssistantWidget";
import {
  EquipoAdminProvider,
  useEquipoAdmin,
} from "../../context/EquipoAdminContext";

function AdministracionShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [menuAbierto, setMenuAbierto] = useState(false);

  const {
    cargando,
    errorAcceso,
    nombreMiembro,
    nombreTitular,
    tipoTitular,
    especialidadTitular,
  } = useEquipoAdmin();

  const esMedico = tipoTitular === "medico";

  const handleCerrarSesion = async () => {
    await supabase.auth.signOut();
    window.location.href = "/login-personal";
  };

  if (cargando) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <div className="w-9 h-9 border-4 border-slate-200 border-t-slate-900 rounded-full animate-spin" />
        <p className="text-sm font-bold text-slate-500">
          Validando credenciales de Equipo Administrativo...
        </p>
      </div>
    );
  }

  if (errorAcceso) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 font-sans">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-slate-200 shadow-lg text-center">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4 text-2xl font-black">
            !
          </div>
          <h1 className="text-xl font-black text-slate-900 mb-2">
            Acceso Restringido
          </h1>
          <p className="text-sm text-slate-600 mb-6">{errorAcceso}</p>
          <button
            onClick={handleCerrarSesion}
            className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3 rounded-xl transition-colors"
          >
            Cerrar Sesión
          </button>
        </div>
      </div>
    );
  }

  const links = [
    {
      name: "Panel Principal",
      href: "/dashboard-administracion",
      icon: "M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z",
    },
    {
      name: "Gestión de Citas",
      href: "/dashboard-administracion/citas",
      icon: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z",
    },
    {
      name: "Directorio de Pacientes",
      href: "/dashboard-administracion/directorio",
      icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z",
    },
    {
      name: "Recaudación (Pagos)",
      href: "/dashboard-administracion/recaudacion",
      icon: "M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
    },
    {
      name: "Facturación SRI",
      href: "/dashboard-administracion/facturacion",
      icon: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
    },
  ];

  const badgeBg = esMedico ? "bg-teal-700" : "bg-indigo-600";
  const activeBg = esMedico
    ? "bg-teal-50 text-teal-800 shadow-sm"
    : "bg-indigo-50 text-indigo-700 shadow-sm";
  const activeIcon = esMedico ? "text-teal-700" : "text-indigo-600";

  return (
    <AssistantProvider userRole="secretaria">
      <div className="flex flex-col md:flex-row min-h-screen bg-slate-50 font-sans overflow-hidden">
        {/* Barra móvil */}
        <div className="md:hidden bg-white border-b border-slate-200 p-4 flex justify-between items-center z-50">
          <div className="flex items-center gap-3">
            <div
              className={`w-8 h-8 ${badgeBg} text-white rounded-lg flex items-center justify-center font-black text-xs shadow-sm`}
            >
              EA
            </div>
            <div>
              <span className="font-bold text-lg text-slate-900 block leading-none">
                Clinesfera
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Equipo Administrativo
              </span>
            </div>
          </div>
          <button
            onClick={() => setMenuAbierto(!menuAbierto)}
            className="text-slate-600 hover:text-slate-900 focus:outline-none p-1"
            aria-label="Abrir menú"
          >
            <svg
              className="w-7 h-7"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              {menuAbierto ? (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M6 18L18 6M6 6l12 12"
                />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 6h16M4 12h16M4 18h16"
                />
              )}
            </svg>
          </button>
        </div>

        {/* Sidebar */}
        <aside
          className={`${menuAbierto ? "flex" : "hidden"} md:flex flex-col w-full md:w-72 bg-white border-b md:border-b-0 md:border-r border-slate-200 shrink-0 absolute md:relative z-40 h-[calc(100vh-73px)] md:h-screen top-[73px md:top-0 shadow-xl md:shadow-none transition-all`}
        >
          <div className="p-6 hidden md:block border-b border-slate-100">
            <div className="flex items-center gap-3 mb-2">
              <div
                className={`w-10 h-10 ${badgeBg} text-white rounded-xl flex items-center justify-center font-black text-sm shadow-sm`}
              >
                EA
              </div>
              <div>
                <span className="font-bold text-xl text-slate-900 tracking-tight block leading-none">
                  Clinesfera
                </span>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider mt-1">
                  Equipo Administrativo
                </p>
              </div>
            </div>
          </div>

          {/* Tarjeta del profesional asignado */}
          <div className="px-4 pt-4">
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Consultorio asignado
              </p>
              <p className="text-sm font-black text-slate-900 truncate mt-0.5">
                {nombreTitular}
              </p>
              {especialidadTitular && (
                <p className="text-xs text-slate-500 truncate">
                  {especialidadTitular}
                </p>
              )}
              <div className="mt-2 pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500 truncate">
                  {nombreMiembro}
                </span>
                <span
                  className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 ${
                    esMedico
                      ? "bg-teal-100 text-teal-800"
                      : "bg-indigo-100 text-indigo-800"
                  }`}
                >
                  {esMedico ? "Médico" : "Psicología"}
                </span>
              </div>
            </div>
          </div>

          <nav className="flex-1 px-4 py-5 space-y-1.5 overflow-y-auto">
            {links.map((link) => {
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.name}
                  href={link.href}
                  onClick={() => setMenuAbierto(false)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-2xl font-medium text-sm transition-all duration-200 ${
                    isActive
                      ? activeBg
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <svg
                    className={`w-5 h-5 ${isActive ? activeIcon : "text-slate-400"}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d={link.icon}
                    />
                  </svg>
                  {link.name}
                </Link>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-100 mt-auto bg-white">
            <button
              onClick={handleCerrarSesion}
              className="flex items-center gap-3 w-full px-4 py-3 text-red-600 hover:bg-red-50 rounded-2xl transition font-medium text-sm"
            >
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                />
              </svg>
              Cerrar Sesión
            </button>
          </div>
        </aside>

        <main className="flex-1 w-full h-[calc(100vh-73px)] md:h-screen overflow-y-auto overflow-x-hidden relative">
          {children}
        </main>

        <AssistantWidget />
      </div>
    </AssistantProvider>
  );
}

export default function AdministracionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <EquipoAdminProvider>
      <AdministracionShell>{children}</AdministracionShell>
    </EquipoAdminProvider>
  );
}
