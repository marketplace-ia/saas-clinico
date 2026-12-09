"use client";
import Link from "next/link";

export default function AccesoPersonalPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 font-sans">
      <div className="w-full max-w-4xl">
        <Link
          href="/"
          className="inline-flex items-center text-slate-500 hover:text-indigo-600 transition mb-8 font-medium"
        >
          <svg
            className="w-5 h-5 mr-2"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M10 19l-7-7m0 0l7-7m-7 7h18"
            />
          </svg>
          Volver a la página principal
        </Link>

        <div className="text-center mb-12">
          <h1 className="text-4xl font-black text-slate-900 mb-3 tracking-tight">
            Portal del Equipo Clínico
          </h1>
          <p className="text-slate-500 text-lg">
            Selecciona tu área de trabajo para acceder a Clinesfera.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <Link
            href="/login-personal"
            className="bg-white rounded-3xl p-10 shadow-sm border border-slate-200 hover:border-teal-500 hover:shadow-xl transition-all group text-center flex flex-col items-center hover:-translate-y-1"
          >
            <div className="w-20 h-20 bg-teal-50 text-teal-700 rounded-2xl flex items-center justify-center text-3xl font-black mb-6 group-hover:scale-105 transition-transform">
              MD
            </div>
            <h2 className="text-2xl font-black text-slate-900 mb-3 group-hover:text-teal-700 transition-colors">
              Portal Especialista
            </h2>
            <p className="text-slate-500 mb-8 text-sm">
              Acceso exclusivo para Médicos y Psicólogos. Gestiona historias
              clínicas, agenda, facturación y tu equipo administrativo.
            </p>
            <div className="mt-auto bg-slate-50 text-slate-700 group-hover:bg-teal-700 group-hover:text-white font-bold py-3 px-8 rounded-xl transition-colors w-full">
              Ingresar como Especialista →
            </div>
          </Link>

          <Link
            href="/login-personal"
            className="bg-white rounded-3xl p-10 shadow-sm border border-slate-200 hover:border-indigo-500 hover:shadow-xl transition-all group text-center flex flex-col items-center hover:-translate-y-1"
          >
            <div className="w-20 h-20 bg-indigo-50 text-indigo-700 rounded-2xl flex items-center justify-center text-3xl font-black mb-6 group-hover:scale-105 transition-transform">
              EA
            </div>
            <h2 className="text-2xl font-black text-slate-900 mb-3 group-hover:text-indigo-700 transition-colors">
              Equipo Administrativo
            </h2>
            <p className="text-slate-500 mb-8 text-sm">
              Acceso para personal administrativo asignado a un especialista.
              Coordina agenda, directorio, recaudación y facturación SRI.
            </p>
            <div className="mt-auto bg-slate-50 text-slate-700 group-hover:bg-indigo-600 group-hover:text-white font-bold py-3 px-8 rounded-xl transition-colors w-full">
              Ingresar como Equipo Administrativo →
            </div>
          </Link>
        </div>

        <div className="mt-8 text-center">
          <Link
            href="/login-personal?activacion=1"
            className="text-sm font-bold text-indigo-600 hover:text-indigo-800 hover:underline"
          >
            ¿Tienes un código de invitación del consultorio? Activa tu cuenta
            aquí →
          </Link>
        </div>
      </div>
    </div>
  );
}
