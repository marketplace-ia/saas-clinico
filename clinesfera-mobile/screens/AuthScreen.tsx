import React, { useState, useEffect } from "react";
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
} from "react-native";
import { supabase } from "../lib/supabase";
import { Ionicons } from "@expo/vector-icons";

// ==========================================
// CÓDIGO MAESTRO CRIPTOGRÁFICO DE CLINESFERA
// ==========================================
const CODIGO_MAESTRO = "XT89-V2P4-K7M6";
const CORREO_SUPERADMIN = "pinedaesteban535@gmail.com";

export default function AuthScreen({ navigation }: any) {
  const [isLogin, setIsLogin] = useState(true);
  const [tipoCuenta, setTipoCuenta] = useState<"paciente" | "psicologo">(
    "paciente",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [codigoAcceso, setCodigoAcceso] = useState("");

  // UX States
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mostrarPassword, setMostrarPassword] = useState(false);

  // 1. EL RADAR INTELIGENTE (Enrutador Dinámico)
  useEffect(() => {
    const verificarSesionExistente = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session) enrutarUsuario(session);
    };
    verificarSesionExistente();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) {
        enrutarUsuario(session);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const enrutarUsuario = async (session: any) => {
    if (!session?.user?.email) return;
    const userEmail = session.user.email;
    setCargando(true);

    try {
      if (userEmail === CORREO_SUPERADMIN) {
        navigation.replace("MainTabs", { screen: "Dashboard" });
        return;
      }

      const { data } = await supabase
        .from("roles_usuarios")
        .select("rol")
        .eq("correo", userEmail)
        .maybeSingle();

      if (data && data.rol) {
        if (data.rol === "psicologo") {
          const { data: perfil } = await supabase
            .from("perfil_psicologo")
            .select("estado_verificacion")
            .eq("psicologo_id", session.user.id)
            .maybeSingle();

          if (!perfil || perfil.estado_verificacion !== "activo") {
            navigation.replace("VerificacionProfesional");
          } else {
            navigation.replace("MainTabs", { screen: "DashboardScreen" });
          }
        } else if (data.rol === "secretaria") {
          navigation.replace("MainTabs", { screen: "DashboardScreen" });
        } else {
          navigation.replace("MainTabs", { screen: "PatientDashboardScreen" });
        }
      } else {
        navigation.replace("MainTabs", { screen: "PatientDashboardScreen" });
      }
    } catch (e) {
      console.error("Error validando rol:", e);
      Alert.alert("Error", "No se pudo validar el rol del usuario.");
    } finally {
      setCargando(false);
    }
  };

  // 2. FUNCIÓN DE REGISTRO
  const handleRegistro = async () => {
    if (!email || !password) {
      setError("Por favor completa todos los campos obligatorios.");
      return;
    }

    const codigoLimpio = codigoAcceso.trim();
    if (tipoCuenta === "psicologo" && codigoLimpio !== CODIGO_MAESTRO) {
      setError("Código de activación profesional inválido.");
      return;
    }

    setCargando(true);
    setError(null);

    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { rol: tipoCuenta, nombre: email.split("@")[0] } },
      });

      if (signUpError) throw new Error(signUpError.message);

      if (!data.session) {
        Alert.alert(
          "Revisa tu correo",
          "Te hemos enviado un enlace para confirmar tu cuenta y activar tu acceso.",
        );
      }
    } catch (err: any) {
      setError(
        err.message === "User already registered"
          ? "Este correo ya está registrado."
          : `Error: ${err.message}`,
      );
    } finally {
      setCargando(false);
    }
  };

  // 3. FUNCIÓN DE LOGIN NORMAL
  const handleLogin = async () => {
    if (!email || !password) {
      setError("Ingresa tu correo y contraseña.");
      return;
    }

    setCargando(true);
    setError(null);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError) throw signInError;
    } catch (err: any) {
      setError(`Credenciales incorrectas o cuenta inexistente.`);
    } finally {
      setCargando(false);
    }
  };

  // 4. FUNCIÓN GOOGLE AUTH (OAuth React Native)
  const handleGoogleAuth = async () => {
    try {
      // En Expo, esto abrirá el navegador seguro del celular para que el usuario elija su cuenta de Google
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
      });
      if (error) throw error;
    } catch (err: any) {
      Alert.alert("Error con Google", "No se pudo conectar con el proveedor.");
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* LOGO Y TÍTULO */}
        <View style={styles.header}>
          <View style={styles.logoBox}>
            <Text style={styles.logoText}>Ψ</Text>
          </View>
          <Text style={styles.title}>
            {isLogin ? "Iniciar Sesión" : "Crear Cuenta"}
          </Text>
          <Text style={styles.subtitle}>
            {isLogin ? "¿No tienes cuenta? " : "¿Ya tienes cuenta? "}
            <Text
              style={styles.linkText}
              onPress={() => {
                setIsLogin(!isLogin);
                setError(null);
              }}
            >
              {isLogin ? "Regístrate aquí" : "Inicia sesión aquí"}
            </Text>
          </Text>
        </View>

        {/* CONTENEDOR BLANCO DEL FORMULARIO */}
        <View style={styles.formContainer}>
          {/* TABS DE ROL (Solo en Registro) */}
          {!isLogin && (
            <View style={styles.tabContainer}>
              <TouchableOpacity
                style={[
                  styles.tabBtn,
                  tipoCuenta === "paciente" && styles.tabBtnActive,
                ]}
                onPress={() => setTipoCuenta("paciente")}
              >
                <Text
                  style={[
                    styles.tabText,
                    tipoCuenta === "paciente" && styles.tabTextActive,
                  ]}
                >
                  Soy Paciente
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.tabBtn,
                  tipoCuenta === "psicologo" && styles.tabBtnActive,
                ]}
                onPress={() => setTipoCuenta("psicologo")}
              >
                <Text
                  style={[
                    styles.tabText,
                    tipoCuenta === "psicologo" && styles.tabTextActive,
                  ]}
                >
                  Soy Especialista
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* CAJA DE ERROR */}
          {error && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={20} color="#ef4444" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {/* CÓDIGO MAESTRO (Solo en Registro > Especialista) */}
          {!isLogin && tipoCuenta === "psicologo" && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Código de Activación Profesional</Text>
              <View style={styles.inputWrapper}>
                <Ionicons
                  name="key-outline"
                  size={20}
                  color="#6366f1"
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.input, styles.inputCode]}
                  placeholder="XXXX-XXXX-XXXX"
                  placeholderTextColor="#94a3b8"
                  value={codigoAcceso}
                  onChangeText={setCodigoAcceso}
                  autoCapitalize="characters"
                />
              </View>
            </View>
          )}

          {/* CAMPOS COMUNES */}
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
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Contraseña</Text>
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

          {/* BOTÓN PRINCIPAL */}
          <TouchableOpacity
            style={[styles.mainButton, cargando && styles.buttonDisabled]}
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

          {/* DIVISOR Y BOTÓN GOOGLE */}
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
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc" },
  scrollContent: { flexGrow: 1, justifyContent: "center", padding: 24 },

  header: { alignItems: "center", marginBottom: 32, marginTop: 20 },
  logoBox: {
    width: 64,
    height: 64,
    backgroundColor: "#4f46e5",
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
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
    marginBottom: 24,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 12,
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
  tabText: { fontSize: 13, fontWeight: "700", color: "#64748b" },
  tabTextActive: { color: "#4f46e5", fontWeight: "800" },

  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fef2f2",
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#fecaca",
    marginBottom: 20,
    gap: 8,
  },
  errorText: { color: "#ef4444", fontSize: 13, fontWeight: "700", flex: 1 },

  inputGroup: { marginBottom: 20 },
  label: { fontSize: 13, fontWeight: "700", color: "#334155", marginBottom: 8 },
  inputWrapper: { position: "relative", justifyContent: "center" },
  inputIcon: { position: "absolute", left: 16, zIndex: 1 },
  eyeIcon: { position: "absolute", right: 16, zIndex: 1, padding: 4 },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 16,
    paddingLeft: 46,
    paddingRight: 46,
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
    marginTop: 24,
    marginBottom: 24,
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
});
