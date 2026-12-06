import Link from "next/link";

export default function PrivacidadPage() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0a0a0a] text-slate-900 dark:text-white p-8 md:p-20">
      <div className="max-w-4xl mx-auto bg-white dark:bg-[#111] p-8 md:p-12 rounded-3xl shadow-xl border border-slate-200 dark:border-white/10">
        <div className="mb-6">
          <Link
            href="/"
            className="text-sm font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            ← Volver a la página principal de Clinesfera
          </Link>
        </div>

        <h1 className="text-4xl font-black mb-4 text-indigo-600 dark:text-indigo-400">
          Política de Privacidad — Clinesfera
        </h1>
        <p className="text-sm text-slate-500 mb-8">
          Última actualización: Diciembre 2026 | Sitio oficial:{" "}
          <a
            href="https://www.clinesfera.app"
            className="underline hover:text-indigo-600 dark:hover:text-indigo-400"
          >
            https://www.clinesfera.app
          </a>
        </p>

        <div className="space-y-8 text-slate-700 dark:text-gray-300 leading-relaxed">
          <section>
            <h2 className="text-2xl font-bold mb-4 text-slate-900 dark:text-white">
              1. Recopilación y Uso de Datos
            </h2>
            <p>
              Clinesfera es una plataforma SaaS de gestión clínica para médicos,
              psicólogos y profesionales de la salud. Recopilamos información
              personal básica (nombre, correo electrónico y datos de contacto)
              para la creación y gestión de cuentas, así como los datos
              operativos necesarios para el funcionamiento de la agenda médica y
              los expedientes clínicos. Estos datos se utilizan exclusivamente
              para proveer el servicio solicitado por el profesional y sus
              pacientes.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold mb-4 text-slate-900 dark:text-white">
              2. Uso de Datos de Google API (Google Calendar)
            </h2>
            <p>
              Clinesfera se integra de manera opcional con Google Calendar
              mediante el protocolo OAuth 2.0 para facilitar el agendamiento de
              consultas clínicas.
            </p>
            <p className="mt-4 p-4 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl font-medium">
              El uso y la transferencia por parte de Clinesfera a cualquier otra
              aplicación de la información recibida de las API de Google se
              ajustarán a la{" "}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-indigo-600 dark:text-indigo-400 underline"
              >
                Política de datos de usuario de los servicios API de Google
              </a>
              , incluidos los requisitos de Uso Limitado (Limited Use).
            </p>
            <ul className="list-disc pl-6 mt-4 space-y-2">
              <li>
                <strong>Permisos solicitados:</strong> Solicitamos únicamente el
                permiso de eventos de Google Calendar (
                <code>calendar.events</code>) cuando el profesional decide
                vincular su cuenta de Google.
              </li>
              <li>
                <strong>Cómo usamos los datos:</strong> Utilizamos este permiso
                estrictamente para crear eventos de citas programadas en
                Clinesfera dentro del calendario del profesional, generar
                enlaces de Google Meet para teleconsultas y enviar invitaciones
                al correo electrónico del paciente. No leemos, modificamos ni
                eliminamos eventos personales ajenos a Clinesfera, ni utilizamos
                datos de Google para publicidad o entrenamiento de modelos de
                inteligencia artificial.
              </li>
              <li>
                <strong>Almacenamiento y protección:</strong> Los tokens de
                acceso y actualización de Google se almacenan de forma segura en
                nuestra base de datos protegida únicamente para ejecutar la
                sincronización autorizada. No vendemos, alquilamos ni
                transferimos datos de usuarios de Google a terceros.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-bold mb-4 text-slate-900 dark:text-white">
              3. Seguridad, Revocación y Derechos del Usuario
            </h2>
            <p>
              Implementamos medidas de seguridad técnicas y administrativas para
              proteger su información. Usted puede revocar el acceso de
              Clinesfera a su cuenta de Google en cualquier momento desde la{" "}
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noopener noreferrer"
                className="text-indigo-600 dark:text-indigo-400 underline"
              >
                configuración de permisos de su cuenta de Google
              </a>
              . Asimismo, tiene derecho a solicitar el acceso, rectificación o
              eliminación completa de su cuenta y de todos los datos asociados
              en Clinesfera escribiéndonos a nuestro correo de contacto.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold mb-4 text-slate-900 dark:text-white">
              4. Contacto
            </h2>
            <p>
              Para dudas sobre el manejo de sus datos, solicitudes de
              eliminación o consultas sobre esta política, contáctenos en:{" "}
              <a
                href="mailto:pinedaesteban535@gmail.com"
                className="text-indigo-600 dark:text-indigo-400 underline font-medium"
              >
                pinedaesteban535@gmail.com
              </a>
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
