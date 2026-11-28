import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  ScrollView,
  StatusBar,
  Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as WebBrowser from "expo-web-browser";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";

WebBrowser.maybeCompleteAuthSession();

type TipoCuentaRegistro = "paciente" | "psicologo" | "medico";

interface LoginScreenProps {
  navigation: {
    navigate: (screen: string, params?: Record<string, unknown>) => void;
  };
}

const CODIGO_MAESTRO = "XT89-V2P4-K7M6";
const WEB_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || "https://saas-clinico-2ge6.vercel.app"
).replace(/\/$/, "");

export default function LoginScreen({ navigation }: LoginScreenProps) {
  const [isLogin, setIsLogin] = useState(true);
  const [tipoCuenta, setTipoCuenta] = useState<TipoCuentaRegistro>("paciente");

  // Campos comunes
  const [nombres, setNombres] = useState("");
  const [apellidos, setApellidos] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [codigoAcceso, setCodigoAcceso] = useState("");

  // Campos médicos opcionales al registrar
  const [especialidad, setEspecialidad] = useState("");
  const [registroSenescyt, setRegistroSenescyt] = useState("");
  const [codigoMsp, setCodigoMsp] = useState("");

  // UX States
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mostrarPassword, setMostrarPassword] = useState(false);

  // Modal de recuperación de contraseña
  const [modalRecuperar, setModalRecuperar] = useState(false);
  const [emailRecuperar, setEmailRecuperar] = useState("");
  const [enviandoRecuperar, setEnviandoRecuperar] = useState(false);

  const esProfesional = tipoCuenta === "psicologo" || tipoCuenta === "medico";
  const accentColor =
    !isLogin && tipoCuenta === "medico" ? "#0d9488" : "#4f46e5";

  const handleRegistro = async () => {
    const emailLimpio = email.trim().toLowerCase();
    const nombresLimpios = nombres.trim();
    const apellidosLimpios = apellidos.trim();

    if (!emailLimpio || !password) {
      setError("Por favor completa tu correo y contraseña.");
      return;
    }

    if (password.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    if (esProfesional && !nombresLimpios) {
      setError("Por favor ingresa tus nombres para tu perfil profesional.");
      return;
    }

    const codigoLimpio = codigoAcceso.trim().toUpperCase();
    if (esProfesional && codigoLimpio !== CODIGO_MAESTRO) {
      setError("Código de activación profesional inválido.");
      return;
    }

    setCargando(true);
    setError(null);

    try {
      const nombreCompleto =
        `${nombresLimpios} ${apellidosLimpios}`.trim() ||
        emailLimpio.split("@")[0];

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: emailLimpio,
        password,
        options: {
          data: {
            rol: tipoCuenta,
            nombre: nombreCompleto,
            nombres: nombresLimpios || nombreCompleto,
            apellidos: apellidosLimpios,
          },
        },
      });

      if (signUpError) throw signUpError;

      // Si hubo sesión inmediata, inicializar perfil base en la tabla del rol
      if (data.session?.user) {
        const userId = data.session.user.id;

        // Registrar/asegurar rol en roles_usuarios
        const { data: rolExistente } = await supabase
          .from("roles_usuarios")
          .select("id")
          .eq("correo", emailLimpio)
          .maybeSingle();

        if (!rolExistente) {
          await supabase.from("roles_usuarios").insert({
            correo: emailLimpio,
            rol: tipoCuenta,
            nombre: nombreCompleto,
          });
        }

        if (tipoCuenta === "medico") {
          await supabase.from("perfil_medico").upsert(
            {
              medico_id: userId,
              nombres: nombresLimpios || nombreCompleto,
              apellidos: apellidosLimpios || "",
              especialidad: especialidad.trim() || "Medicina General",
              registro_senescyt: registroSenescyt.trim() || null,
              codigo_msp: codigoMsp.trim() || null,
              estado_verificacion: "pendiente",
              updated_at: new Date().toISOString(),
            },
            { onConflict: "medico_id" },
          );
        } else if (tipoCuenta === "psicologo") {
          await supabase.from("perfil_psicologo").upsert(
            {
              psicologo_id: userId,
              nombres: nombresLimpios || nombreCompleto,
              apellidos: apellidosLimpios || "",
              especialidad: especialidad.trim() || "Psicología Clínica",
              estado_verificacion: "pendiente",
            },
            { onConflict: "psicologo_id" },
          );
        }
      } else {
        Alert.alert(
          "Revisa tu correo",
          "Te hemos enviado un enlace para confirmar tu cuenta y activar tu acceso a Clinesfera.",
        );
        setIsLogin(true);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo completar el registro.";
      setError(
        msg.toLowerCase().includes("already registered")
          ? "Este correo ya está registrado."
          : `Error: ${msg}`,
      );
    } finally {
      setCargando(false);
    }
  };

  const handleLogin = async () => {
    const emailLimpio = email.trim().toLowerCase();

    if (!emailLimpio || !password) {
      setError("Ingresa tu correo y contraseña.");
      return;
    }

    setCargando(true);
    setError(null);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: emailLimpio,
        password,
      });

      if (signInError) throw signInError;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.toLowerCase().includes("email not confirmed")) {
        setError("Debes confirmar tu correo antes de ingresar.");
      } else {
        setError("Credenciales incorrectas o cuenta inexistente.");
      }
    } finally {
      setCargando(false);
    }
  };

  const handleGoogleAuth = async () => {
    setError(null);
    try {
      const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${WEB_BASE_URL}/auth/callback`,
          skipBrowserRedirect: Platform.OS !== "web",
        },
      });

      if (oauthError) throw oauthError;

      if (Platform.OS !== "web" && data?.url) {
        await WebBrowser.openBrowserAsync(data.url);
      }
    } catch {
      Alert.alert(
        "Error con Google",
        "No se pudo conectar con el proveedor de Google.",
      );
    }
  };

  const handleRecuperarPassword = async () => {
    const correoLimpio = emailRecuperar.trim().toLowerCase();
    if (!correoLimpio) {
      Alert.alert("Correo requerido", "Ingresa el correo de tu cuenta.");
      return;
    }

    setEnviandoRecuperar(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        correoLimpio,
        {
          redirectTo: `${WEB_BASE_URL}/actualizar-password`,
        },
      );
      if (resetError) throw resetError;

      Alert.alert(
        "Enlace enviado",
        "Revisa tu bandeja de entrada para restablecer tu contraseña.",
      );
      setModalRecuperar(false);
      setEmailRecuperar("");
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Error enviando el correo.";
      Alert.alert("No se pudo enviar", msg);
    } finally {
      setEnviandoRecuperar(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <View
              style={[
                styles.logoBox,
                { backgroundColor: accentColor, shadowColor: accentColor },
              ]}
            >
              <Text style={styles.logoText}>Ψ</Text>
            </View>
            <Text style={styles.title}>
              {isLogin ? "Iniciar Sesión" : "Crear Cuenta"}
            </Text>
            <Text style={styles.subtitle}>
              {isLogin ? "¿No tienes cuenta? " : "¿Ya tienes cuenta? "}
              <Text
                style={[styles.linkText, { color: accentColor }]}
                onPress={() => {
                  setIsLogin(!isLogin);
                  setError(null);
                }}
              >
                {isLogin ? "Regístrate aquí" : "Inicia sesión aquí"}
              </Text>
            </Text>
          </View>

          <View style={styles.formContainer}>
            {!isLogin && (
              <View style={styles.tabContainer}>
                {(
                  [
                    { key: "paciente", label: "Paciente" },
                    { key: "psicologo", label: "Psicólogo" },
                    { key: "medico", label: "Médico" },
                  ] as const
                ).map((item) => {
                  const activo = tipoCuenta === item.key;
                  return (
                    <TouchableOpacity
                      key={item.key}
                      style={[styles.tabBtn, activo && styles.tabBtnActive]}
                      onPress={() => {
                        setTipoCuenta(item.key);
                        setError(null);
                      }}
                    >
                      <Text
                        style={[
                          styles.tabText,
                          activo && {
                            color:
                              item.key === "medico" ? "#0d9488" : "#4f46e5",
                            fontWeight: "800",
                          },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {error && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={20} color="#ef4444" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            {!isLogin && (
              <View style={styles.rowInputs}>
                <View style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}>
                  <Text style={styles.label}>Nombres</Text>
                  <TextInput
                    style={styles.inputSimple}
                    placeholder="Ej. María"
                    placeholderTextColor="#94a3b8"
                    value={nombres}
                    onChangeText={setNombres}
                  />
                </View>
                <View style={[styles.inputGroup, { flex: 1, marginLeft: 8 }]}>
                  <Text style={styles.label}>Apellidos</Text>
                  <TextInput
                    style={styles.inputSimple}
                    placeholder="Ej. Pérez"
                    placeholderTextColor="#94a3b8"
                    value={apellidos}
                    onChangeText={setApellidos}
                  />
                </View>
              </View>
            )}

            {!isLogin && esProfesional && (
              <>
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>
                    Código de Activación Profesional
                  </Text>
                  <View style={styles.inputWrapper}>
                    <Ionicons
                      name="key-outline"
                      size={20}
                      color={accentColor}
                      style={styles.inputIcon}
                    />
                    <TextInput
                      style={[
                        styles.input,
                        styles.inputCode,
                        { color: accentColor },
                      ]}
                      placeholder="XXXX-XXXX-XXXX"
                      placeholderTextColor="#94a3b8"
                      value={codigoAcceso}
                      onChangeText={setCodigoAcceso}
                      autoCapitalize="characters"
                    />
                  </View>
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Especialidad</Text>
                  <TextInput
                    style={styles.inputSimple}
                    placeholder={
                      tipoCuenta === "medico"
                        ? "Ej. Medicina General, Pediatría"
                        : "Ej. Psicología Clínica"
                    }
                    placeholderTextColor="#94a3b8"
                    value={especialidad}
                    onChangeText={setEspecialidad}
                  />
                </View>
              </>
            )}

            {!isLogin && tipoCuenta === "medico" && (
              <View style={styles.rowInputs}>
                <View style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}>
                  <Text style={styles.label}>Reg. SENESCYT</Text>
                  <TextInput
                    style={styles.inputSimple}
                    placeholder="Opcional ahora"
                    placeholderTextColor="#94a3b8"
                    value={registroSenescyt}
                    onChangeText={setRegistroSenescyt}
                  />
                </View>
                <View style={[styles.inputGroup, { flex: 1, marginLeft: 8 }]}>
                  <Text style={styles.label}>Código MSP</Text>
                  <TextInput
                    style={styles.inputSimple}
                    placeholder="Opcional ahora"
                    placeholderTextColor="#94a3b8"
                    value={codigoMsp}
                    onChangeText={setCodigoMsp}
                  />
                </View>
              </View>
            )}

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Correo electrónico</Text>
              <View style={styles.inputWrapper}>
                <Ionicons
                  name="mail-outline"
                  size={20}
                  color="#94a3b8"
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  placeholder="tu@correo.com"
                  placeholderTextColor="#94a3b8"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <View style={styles.labelRow}>
                <Text style={[styles.label, { marginBottom: 0 }]}>
                  Contraseña
                </Text>
                {isLogin && (
                  <TouchableOpacity
                    onPress={() => {
                      setEmailRecuperar(email);
                      setModalRecuperar(true);
                    }}
                  >
                    <Text style={[styles.forgotText, { color: accentColor }]}>
                      ¿Olvidaste tu contraseña?
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
              <View style={styles.inputWrapper}>
                <Ionicons
                  name="lock-closed-outline"
                  size={20}
                  color="#94a3b8"
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  placeholder="••••••••"
                  placeholderTextColor="#94a3b8"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!mostrarPassword}
                />
                <TouchableOpacity
                  style={styles.eyeIcon}
                  onPress={() => setMostrarPassword(!mostrarPassword)}
                >
                  <Ionicons
                    name={mostrarPassword ? "eye-off-outline" : "eye-outline"}
                    size={22}
                    color="#94a3b8"
                  />
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              style={[
                styles.mainButton,
                { backgroundColor: accentColor, shadowColor: accentColor },
                cargando && styles.buttonDisabled,
              ]}
              onPress={isLogin ? handleLogin : handleRegistro}
              disabled={cargando}
              activeOpacity={0.8}
            >
              {cargando ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.buttonText}>
                  {isLogin ? "Ingresar al portal" : "Registrarme ahora"}
                </Text>
              )}
            </TouchableOpacity>

            <View style={styles.dividerContainer}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>O ingresa con</Text>
              <View style={styles.dividerLine} />
            </View>

            <TouchableOpacity
              style={styles.googleButton}
              onPress={handleGoogleAuth}
              activeOpacity={0.8}
            >
              <Ionicons name="logo-google" size={20} color="#0f172a" />
              <Text style={styles.googleButtonText}>Continuar con Google</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.directoryButton}
              onPress={() => navigation.navigate("Directorio")}
              activeOpacity={0.8}
            >
              <Ionicons name="search-outline" size={18} color={accentColor} />
              <Text
                style={[styles.directoryButtonText, { color: accentColor }]}
              >
                Explorar Directorio de Especialistas
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* MODAL RECUPERAR CONTRASEÑA */}
      <Modal
        visible={modalRecuperar}
        transparent
        animationType="fade"
        onRequestClose={() => setModalRecuperar(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Recuperar Contraseña</Text>
              <TouchableOpacity onPress={() => setModalRecuperar(false)}>
                <Ionicons name="close" size={24} color="#64748b" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>
              Ingresa el correo asociado a tu cuenta y te enviaremos un enlace
              de recuperación.
            </Text>
            <TextInput
              style={[styles.inputSimple, { marginBottom: 16 }]}
              placeholder="tu@correo.com"
              placeholderTextColor="#94a3b8"
              value={emailRecuperar}
              onChangeText={setEmailRecuperar}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <TouchableOpacity
              style={[
                styles.mainButton,
                { marginTop: 0 },
                enviandoRecuperar && styles.buttonDisabled,
              ]}
              onPress={handleRecuperarPassword}
              disabled={enviandoRecuperar}
            >
              {enviandoRecuperar ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.buttonText}>Enviar enlace</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  container: { flex: 1, backgroundColor: "#f8fafc" },
  scrollContent: { flexGrow: 1, justifyContent: "center", padding: 24 },
  header: { alignItems: "center", marginBottom: 28, marginTop: 12 },
  logoBox: {
    width: 64,
    height: 64,
    backgroundColor: "#4f46e5",
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 18,
    shadowColor: "#4f46e5",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  logoText: { color: "#ffffff", fontSize: 32, fontWeight: "900" },
  title: { fontSize: 28, fontWeight: "900", color: "#0f172a", marginBottom: 8 },
  subtitle: { fontSize: 14, color: "#64748b", fontWeight: "500" },
  linkText: { color: "#4f46e5", fontWeight: "800" },
  formContainer: {
    backgroundColor: "#ffffff",
    padding: 24,
    borderRadius: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
    elevation: 5,
  },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: "#f1f5f9",
    padding: 4,
    borderRadius: 12,
    marginBottom: 20,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  tabBtnActive: {
    backgroundColor: "#ffffff",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  tabText: { fontSize: 12, fontWeight: "700", color: "#64748b" },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fef2f2",
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#fecaca",
    marginBottom: 18,
    gap: 8,
  },
  errorText: { color: "#ef4444", fontSize: 13, fontWeight: "700", flex: 1 },
  rowInputs: { flexDirection: "row" },
  inputGroup: { marginBottom: 18 },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  label: { fontSize: 13, fontWeight: "700", color: "#334155", marginBottom: 8 },
  forgotText: { fontSize: 12, fontWeight: "700" },
  inputWrapper: { position: "relative", justifyContent: "center" },
  inputIcon: { position: "absolute", left: 16, zIndex: 1 },
  eyeIcon: { position: "absolute", right: 16, zIndex: 1, padding: 4 },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 15,
    paddingLeft: 46,
    paddingRight: 46,
    fontSize: 15,
    color: "#0f172a",
  },
  inputSimple: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: "#0f172a",
  },
  inputCode: {
    backgroundColor: "#eef2ff",
    borderColor: "#c7d2fe",
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
    letterSpacing: 2,
    fontWeight: "900",
    color: "#4f46e5",
  },
  mainButton: {
    backgroundColor: "#4f46e5",
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 8,
    shadowColor: "#4f46e5",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  buttonDisabled: {
    backgroundColor: "#94a3b8",
    shadowOpacity: 0,
    elevation: 0,
  },
  buttonText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  dividerContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 22,
    marginBottom: 22,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: "#e2e8f0" },
  dividerText: {
    marginHorizontal: 12,
    color: "#94a3b8",
    fontSize: 13,
    fontWeight: "600",
  },
  googleButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: "#ffffff",
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  googleButtonText: { color: "#0f172a", fontSize: 15, fontWeight: "700" },
  directoryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 14,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#f1f5f9",
  },
  directoryButtonText: { fontSize: 14, fontWeight: "800" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    backgroundColor: "#ffffff",
    borderRadius: 24,
    padding: 24,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: "900", color: "#0f172a" },
  modalSubtitle: {
    fontSize: 13,
    color: "#64748b",
    lineHeight: 20,
    marginBottom: 16,
  },
});
