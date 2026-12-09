"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import Link from "next/link";
import { useLanguage, LangType } from "../../context/LanguageContext";

interface AdminAuthTranslation {
  title: string;
  subtitle: string;
  activationBanner: string;
  email: string;
  pass: string;
  btn: string;
  loading: string;
  error: string;
  or: string;
  googleBtn: string;
  forgot: string;
  patientError: string;
  haveInvite: string;
  activateLink: string;
}

const translations: Record<LangType, AdminAuthTranslation> = {
  es: {
    title: "Acceso Administrativo",
    subtitle:
      "Portal exclusivo para Médicos, Psicólogos y Equipo Administrativo",
    activationBanner:
      "Modo activación: inicia sesión con tu cuenta para ingresar el código de invitación de tu especialista.",
    email: "Correo corporativo",
    pass: "Contraseña",
    btn: "Ingresar al Sistema Clínico",
    loading: "Verificando...",
    error: "Error al iniciar sesión.",
    or: "O ingresa con",
    googleBtn: "Continuar con Google",
    forgot: "¿Olvidaste tu contraseña?",
    patientError:
      "Acceso denegado. Este portal es exclusivo para personal clínico y equipo administrativo.",
    haveInvite: "¿Tienes un código de invitación del consultorio?",
    activateLink: "Activar cuenta de Equipo Administrativo",
  },
  en: {
    title: "Administrative Access",
    subtitle:
      "Exclusive portal for Doctors, Psychologists, and Administrative Team",
    activationBanner:
      "Activation mode: sign in with your account to enter your specialist's invitation code.",
    email: "Corporate Email",
    pass: "Password",
    btn: "Enter Clinical System",
    loading: "Verifying...",
    error: "Error logging in.",
    or: "Or log in with",
    googleBtn: "Continue with Google",
    forgot: "Forgot your password?",
    patientError:
      "Access denied. This portal is for clinical and administrative staff only.",
    haveInvite: "Have a clinic invitation code?",
    activateLink: "Activate Administrative Team account",
  },
  zh: {
    title: "管理访问",
    subtitle: "医生、心理学家和行政团队的专属门户",
    activationBanner: "激活模式：请先登录您的账户，然后输入专家提供的邀请码。",
    email: "企业电子邮件",
    pass: "密码",
    btn: "进入临床系统",
    loading: "正在验证...",
    error: "登录时出错。",
    or: "或使用以下方式登录",
    googleBtn: "使用 Google 继续",
    forgot: "忘记密码？",
    patientError: "拒绝访问。此门户仅供临床和行政人员使用。",
    haveInvite: "有诊所邀请码吗？",
    activateLink: "激活行政团队账户",
  },
  hi: {
    title: "प्रशासनिक पहुँच",
    subtitle: "डॉक्टरों, मनोवैज्ञानिकों और प्रशासनिक टीम के लिए विशेष पोर्टल",
    activationBanner:
      "सक्रियण मोड: अपने विशेषज्ञ का आमंत्रण कोड दर्ज करने के लिए साइन इन करें।",
    email: "कॉर्पोरेट ईमेल",
    pass: "पासवर्ड",
    btn: "क्लिनिकल सिस्टम में प्रवेश करें",
    loading: "पुष्टि की जा रही है...",
    error: "लॉग इन करने में त्रुटि।",
    or: "या इसके साथ लॉग इन करें",
    googleBtn: "Google के साथ जारी रखें",
    forgot: "क्या आप अपना पासवर्ड भूल गए?",
    patientError:
      "प्रवेश निषेध। यह पोर्टल केवल नैदानिक और प्रशासनिक कर्मचारियों के लिए है।",
    haveInvite: "क्या आपके पास क्लिनिक आमंत्रण कोड है?",
    activateLink: "प्रशासनिक टीम खाता सक्रिय करें",
  },
  fr: {
    title: "Accès Administratif",
    subtitle:
      "Portail exclusif pour les médecins, psychologues et l'équipe administrative",
    activationBanner:
      "Mode activation : connectez-vous pour saisir le code d'invitation de votre spécialiste.",
    email: "E-mail professionnel",
    pass: "Mot de passe",
    btn: "Entrer dans le système clinique",
    loading: "Vérification...",
    error: "Erreur de connexion.",
    or: "Ou connectez-vous avec",
    googleBtn: "Continuer avec Google",
    forgot: "Mot de passe oublié ?",
    patientError:
      "Accès refusé. Ce portail est réservé au personnel clinique et administratif.",
    haveInvite: "Vous avez un code d'invitation du cabinet ?",
    activateLink: "Activer un compte Équipe Administrative",
  },
  ar: {
    title: "الوصول الإداري",
    subtitle: "بوابة حصرية للأطباء وعلماء النفس والفريق الإداري",
    activationBanner:
      "وضع التفعيل: قم بتسجيل الدخول لإدخال رمز الدعوة المقدم من المختص.",
    email: "البريد الإلكتروني للشركة",
    pass: "كلمة المرور",
    btn: "الدخول إلى النظام السريري",
    loading: "جاري التحقق...",
    error: "خطأ في تسجيل الدخول.",
    or: "أو سجل دخولك باستخدام",
    googleBtn: "المتابعة باستخدام Google",
    forgot: "هل نسيت كلمة المرور؟",
    patientError: "تم الرفض. هذه البوابة مخصصة للطاقم الطبي والإداري فقط.",
    haveInvite: "هل لديك رمز دعوة من العيادة؟",
    activateLink: "تفعيل حساب الفريق الإداري",
  },
};

function LoginPersonalContent() {
  const searchParams = useSearchParams();
  const modoActivacion = searchParams.get("activacion") === "1";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  const { lang, isRtl } = useLanguage();
  const t = translations[lang];

  useEffect(() => {
    const enrutarPersonal = async (session: { user?: { email?: string } }) => {
      if (!session?.user?.email) return;
      const userEmail = session.user.email;

      setCargando(true);

      try {
        const { data } = await supabase
          .from("roles_usuarios")
          .select("rol")
          .eq("correo", userEmail)
          .maybeSingle();

        const rol = (data?.rol || "").toLowerCase().trim();

        if (rol === "psicologo") {
          window.location.href = "/dashboard-psicologo";
          return;
        }

        if (rol === "medico") {
          window.location.href = "/dashboard-medico";
          return;
        }

        if (rol === "equipo_administrativo" || rol === "secretaria") {
          window.location.href = "/dashboard-administracion";
          return;
        }

        if (modoActivacion) {
          window.location.href = "/activacion-administracion";
          return;
        }

        await supabase.auth.signOut();
        setError(t.patientError);
        setCargando(false);
      } catch (e) {
        console.error("Error validando personal:", e);
        await supabase.auth.signOut();
        setError(t.error);
        setCargando(false);
      }
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) void enrutarPersonal(session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) {
        void enrutarPersonal(session);
      }
    });

    return () => subscription.unsubscribe();
  }, [t.patientError, t.error, modoActivacion]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setCargando(true);
    setError("");
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (signInError) throw signInError;
    } catch (err: unknown) {
      if (err instanceof Error) setError(err.message);
      else setError(t.error);
      setCargando(false);
    }
  };

  const handleGoogleAuth = async () => {
    try {
      const destino = modoActivacion
        ? `${window.location.origin}/login-personal?activacion=1`
        : `${window.location.origin}/login-personal`;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: destino,
        },
      });
      if (error) throw error;
    } catch (err: unknown) {
      if (err instanceof Error) setError(err.message);
      else setError(t.error);
    }
  };

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      className="min-h-screen bg-slate-50 dark:bg-[#0a0a0a] flex flex-col justify-center py-12 px-6 lg:px-8 transition-colors duration-300"
    >
      <div className="absolute top-6 left-6 md:top-10 md:left-10">
        <Link
          href="/"
          className="w-10 h-10 bg-white dark:bg-[#111] border border-slate-200 dark:border-white/10 rounded-full flex items-center justify-center text-slate-500 hover:text-indigo-600 transition-colors shadow-sm"
        >
          <svg
            className={`w-5 h-5 ${isRtl ? "rotate-180" : ""}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M10 19l-7-7m0 0l7-7m-7 7h18"
            />
          </svg>
        </Link>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10">
        <div className="flex justify-center">
          <div className="w-12 h-12 bg-linear-to-br from-indigo-500 to-teal-400 text-white rounded-xl flex items-center justify-center font-black text-xl shadow-lg">
            C
          </div>
        </div>
        <h2 className="mt-6 text-center text-3xl font-black text-slate-900 dark:text-white tracking-tight">
          {t.title}
        </h2>
        <p className="mt-2 text-center text-sm font-medium text-slate-500 dark:text-gray-400">
          {t.subtitle}
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md relative z-10">
        <div className="bg-white dark:bg-[#111] py-8 px-6 shadow-xl rounded-3xl border border-slate-200 dark:border-white/10 sm:px-10 transition-colors duration-300">
          {modoActivacion && (
            <div className="mb-6 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 p-4 rounded-xl text-xs font-bold border border-indigo-200 dark:border-indigo-500/30">
              {t.activationBanner}
            </div>
          )}

          <form className="space-y-6" onSubmit={handleLogin}>
            {error && (
              <div
                role="alert"
                className="bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 p-4 rounded-xl text-sm font-bold border border-red-100 dark:border-red-500/30"
              >
                {error}
              </div>
            )}
            <div>
              <label className="block text-sm font-bold text-slate-700 dark:text-gray-300 mb-2">
                {t.email}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="appearance-none block w-full px-4 py-3 bg-slate-50 dark:bg-[#0a0a0a] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"
                placeholder="doctor@clinesfera.com"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-bold text-slate-700 dark:text-gray-300">
                  {t.pass}
                </label>
                <Link
                  href="/recuperar"
                  className="text-sm font-bold text-indigo-600 dark:text-teal-400 hover:text-indigo-500 transition-colors"
                >
                  {t.forgot}
                </Link>
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="appearance-none block w-full px-4 py-3 bg-slate-50 dark:bg-[#0a0a0a] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"
                placeholder="••••••••"
              />
            </div>

            <div>
              <button
                type="submit"
                disabled={cargando}
                className="w-full flex justify-center py-3.5 px-4 border border-transparent rounded-xl shadow-md text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none disabled:bg-slate-400 dark:disabled:bg-slate-800 transition-colors"
              >
                {cargando ? t.loading : t.btn}
              </button>
            </div>
          </form>

          <div className="mt-6 relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200 dark:border-white/10"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-3 bg-white dark:bg-[#111] text-slate-500 font-medium">
                {t.or}
              </span>
            </div>
          </div>

          <div className="mt-6">
            <button
              onClick={handleGoogleAuth}
              type="button"
              className="w-full flex justify-center items-center gap-3 py-3.5 px-4 border border-slate-200 dark:border-white/10 rounded-xl shadow-sm text-sm font-bold text-slate-700 dark:text-gray-300 bg-white dark:bg-[#0a0a0a] hover:bg-slate-50 dark:hover:bg-[#151515] focus:outline-none transition-colors"
            >
              <svg
                className="w-5 h-5"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  fill="#4285F4"
                />
                <path
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  fill="#34A853"
                />
                <path
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  fill="#FBBC05"
                />
                <path
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  fill="#EA4335"
                />
              </svg>
              {t.googleBtn}
            </button>
          </div>

          {!modoActivacion && (
            <div className="mt-6 pt-5 border-t border-slate-100 dark:border-white/10 text-center">
              <p className="text-xs text-slate-500 dark:text-gray-400 mb-1">
                {t.haveInvite}
              </p>
              <Link
                href="/login-personal?activacion=1"
                className="text-xs font-bold text-indigo-600 dark:text-teal-400 hover:underline"
              >
                {t.activateLink} →
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPersonalPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 dark:bg-[#0a0a0a] flex items-center justify-center">
          <div className="w-8 h-8 border-4 border-slate-200 border-t-indigo-600 rounded-full animate-spin" />
        </div>
      }
    >
      <LoginPersonalContent />
    </Suspense>
  );
}
