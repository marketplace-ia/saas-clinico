import React, { useState, useEffect } from "react";
import { View, StyleSheet, ActivityIndicator } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "./lib/supabase";
import { Session } from "@supabase/supabase-js";

import LoginScreen from "./screens/LoginScreen";
import DashboardScreen from "./screens/DashboardScreen";
import AgendaScreen from "./screens/AgendaScreen";
import ComunidadScreen from "./screens/ComunidadScreen";
import PacientesScreen from "./screens/PacientesScreen";
import FinancialScreen from "./screens/FinancialScreen";
import PatientDashboardScreen from "./screens/PatientDashboardScreen";
import NewAppointmentScreen from "./screens/NewAppointmentScreen";
import HistoriaClinicaScreen from "./screens/HistoriaClinicaScreen";
import PatientDetailsScreen from "./screens/PatientDetailsScreen";
import DirectorioScreen from "./screens/DirectorioScreen";
import PerfilPublicoScreen from "./screens/PerfilPublicoScreen";
import PerfilProfesionalScreen from "./screens/PerfilProfesionalScreen";
import NotasScreen from "./screens/NotasScreen";
import CertificadosRecetasScreen from "./screens/CertificadosRecetasScreen";
import ConfigBancariaScreen from "./screens/ConfigBancariaScreen";
import FacturacionSRIScreen from "./screens/FacturacionSRIScreen";
import EquipoScreen from "./screens/EquipoScreen";
import ConsentimientosScreen from "./screens/ConsentimientosScreen";
import ConstructorHistoriasScreen from "./screens/ConstructorHistoriasScreen";
import CopilotoIAScreen from "./screens/CopilotoIAScreen";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const LightTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: "#f8fafc",
    card: "#ffffff",
    text: "#0f172a",
  },
};

const TAB_BAR_STYLE = {
  backgroundColor: "#ffffff",
  borderTopWidth: 1,
  borderTopColor: "#f1f5f9",
  elevation: 10,
  shadowColor: "#000",
  shadowOffset: { width: 0, height: -4 },
  shadowOpacity: 0.05,
  shadowRadius: 10,
  height: 65,
  paddingBottom: 10,
  paddingTop: 8,
};

function normalizarRol(raw?: string | null): RolUsuario {
  const rol = (raw || "").toLowerCase().trim();
  if (
    rol === "psicologo" ||
    rol === "medico" ||
    rol === "secretaria" ||
    rol === "paciente"
  ) {
    return rol;
  }
  return "paciente";
}

function getColorRol(userRole: RolUsuario | null): string {
  if (userRole === "medico") return "#0d9488";
  if (userRole === "secretaria") return "#0284c7";
  if (userRole === "paciente") return "#7c3aed";
  return "#4f46e5";
}

// ----------------------------------------------------
// NAVEGADORES DE PESTAÑAS (MENÚ INFERIOR)
// ----------------------------------------------------

// Soporta Psicólogo (#4f46e5) y Médico (#0d9488) pasando sesión y rol
const PsychologistTabs = ({
  session,
  userRole,
}: {
  session: Session | null;
  userRole: RolUsuario | null;
}) => {
  const activeColor = getColorRol(userRole);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarIcon: ({ focused, color }) => {
          let iconName: keyof typeof Ionicons.glyphMap = "help";
          if (route.name === "Agenda")
            iconName = focused ? "today" : "today-outline";
          if (route.name === "Calendario")
            iconName = focused ? "calendar" : "calendar-outline";
          if (route.name === "Pacientes")
            iconName = focused ? "people" : "people-outline";
          if (route.name === "Finanzas")
            iconName = focused ? "wallet" : "wallet-outline";
          if (route.name === "Comunidad")
            iconName = focused ? "earth" : "earth-outline";

          return <Ionicons name={iconName} size={24} color={color} />;
        },
        tabBarActiveTintColor: activeColor,
        tabBarInactiveTintColor: "#94a3b8",
        tabBarStyle: TAB_BAR_STYLE,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
      })}
    >
      <Tab.Screen
        name="Agenda"
        component={DashboardScreen}
        initialParams={{ session, userRole }}
      />
      <Tab.Screen
        name="Calendario"
        component={AgendaScreen}
        initialParams={{ session, userRole }}
      />
      <Tab.Screen
        name="Pacientes"
        component={PacientesScreen}
        initialParams={{ session, userRole }}
      />
      <Tab.Screen
        name="Finanzas"
        component={FinancialScreen}
        initialParams={{ session, userRole }}
      />
      <Tab.Screen
        name="Comunidad"
        component={ComunidadScreen}
        initialParams={{ session, userRole }}
      />
    </Tab.Navigator>
  );
};

const PatientTabs = ({
  session,
  userRole,
}: {
  session: Session | null;
  userRole: RolUsuario | null;
}) => (
  <Tab.Navigator
    screenOptions={({ route }) => ({
      headerShown: false,
      tabBarIcon: ({ focused, color }) => {
        let iconName: keyof typeof Ionicons.glyphMap = "heart-outline";
        if (route.name === "Paciente")
          iconName = focused ? "heart" : "heart-outline";
        if (route.name === "Comunidad")
          iconName = focused ? "earth" : "earth-outline";

        return <Ionicons name={iconName} size={24} color={color} />;
      },
      tabBarActiveTintColor: "#7c3aed",
      tabBarInactiveTintColor: "#94a3b8",
      tabBarStyle: TAB_BAR_STYLE,
      tabBarLabelStyle: { fontSize: 12, fontWeight: "700" },
    })}
  >
    <Tab.Screen
      name="Paciente"
      component={PatientDashboardScreen}
      initialParams={{ session, userRole }}
    />
    <Tab.Screen
      name="Comunidad"
      component={ComunidadScreen}
      initialParams={{ session, userRole }}
    />
  </Tab.Navigator>
);

const SecretaryTabs = ({
  session,
  userRole,
}: {
  session: Session | null;
  userRole: RolUsuario | null;
}) => (
  <Tab.Navigator
    screenOptions={({ route }) => ({
      headerShown: false,
      tabBarIcon: ({ focused, color }) => {
        let iconName: keyof typeof Ionicons.glyphMap = "calendar-outline";
        if (route.name === "Citas")
          iconName = focused ? "calendar" : "calendar-outline";
        if (route.name === "Pacientes")
          iconName = focused ? "people" : "people-outline";
        if (route.name === "Finanzas")
          iconName = focused ? "cash" : "cash-outline";

        return <Ionicons name={iconName} size={24} color={color} />;
      },
      tabBarActiveTintColor: "#0284c7",
      tabBarInactiveTintColor: "#94a3b8",
      tabBarStyle: TAB_BAR_STYLE,
      tabBarLabelStyle: { fontSize: 12, fontWeight: "700" },
    })}
  >
    <Tab.Screen
      name="Citas"
      component={AgendaScreen}
      initialParams={{ session, userRole }}
    />
    <Tab.Screen
      name="Pacientes"
      component={PacientesScreen}
      initialParams={{ session, userRole }}
    />
    <Tab.Screen
      name="Finanzas"
      component={FinancialScreen}
      initialParams={{ session, userRole }}
    />
  </Tab.Navigator>
);

// ----------------------------------------------------
// NAVEGADORES PRINCIPALES (STACKS)
// ----------------------------------------------------

const AuthStack = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="Login" component={LoginScreen} />
    <Stack.Screen name="Directorio" component={DirectorioScreen} />
    <Stack.Screen name="PerfilPublico" component={PerfilPublicoScreen} />
  </Stack.Navigator>
);

const MainStack = ({
  userRole,
  session,
}: {
  userRole: RolUsuario | null;
  session: Session | null;
}) => {
  const accentColor = getColorRol(userRole);

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="MainTabs">
        {() =>
          userRole === "paciente" ? (
            <PatientTabs session={session} userRole={userRole} />
          ) : userRole === "secretaria" ? (
            <SecretaryTabs session={session} userRole={userRole} />
          ) : (
            <PsychologistTabs session={session} userRole={userRole} />
          )
        }
      </Stack.Screen>

      <Stack.Screen
        name="NuevaCita"
        component={NewAppointmentScreen}
        options={{
          headerShown: true,
          headerTitle: "Agendar Cita",
          headerBackTitle: "Volver",
          headerTintColor: accentColor,
        }}
      />

      <Stack.Screen
        name="HistoriaClinica"
        component={HistoriaClinicaScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="DetallePaciente"
        component={PatientDetailsScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="Directorio"
        component={DirectorioScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="PerfilPublico"
        component={PerfilPublicoScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="PerfilProfesional"
        component={PerfilProfesionalScreen}
        initialParams={{ session, userRole }}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="Notas"
        component={NotasScreen}
        initialParams={{ session, userRole }}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="CertificadosRecetas"
        component={CertificadosRecetasScreen}
        initialParams={{ session, userRole }}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="ConfigBancaria"
        component={ConfigBancariaScreen}
        initialParams={{ session, userRole }}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="FacturacionSRI"
        component={FacturacionSRIScreen}
        initialParams={{ session, userRole }}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="Equipo"
        component={EquipoScreen}
        initialParams={{ session, userRole }}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="Consentimientos"
        component={ConsentimientosScreen}
        initialParams={{ session, userRole }}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="ConstructorHistorias"
        component={ConstructorHistoriasScreen}
        initialParams={{ session, userRole }}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="CopilotoIA"
        component={CopilotoIAScreen}
        initialParams={{ session, userRole }}
        options={{ headerShown: false }}
      />
    </Stack.Navigator>
  );
};

// ----------------------------------------------------
// CEREBRO PRINCIPAL DE LA APP
// ----------------------------------------------------

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [userRole, setUserRole] = useState<RolUsuario | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let mounted = true;

    const fetchRole = async (activeSession: Session) => {
      const email = activeSession.user?.email;
      const metadataRol = activeSession.user?.user_metadata?.rol as
        | string
        | undefined;

      if (!email) {
        if (mounted) {
          setUserRole(normalizarRol(metadataRol));
          setIsReady(true);
        }
        return;
      }

      try {
        const { data, error } = await supabase
          .from("roles_usuarios")
          .select("rol")
          .eq("correo", email)
          .maybeSingle();

        if (error) {
          console.log("Error consultando roles_usuarios:", error.message);
        }

        if (mounted) {
          setUserRole(normalizarRol(data?.rol || metadataRol));
        }
      } catch (e) {
        console.log("Error obteniendo rol:", e);
        if (mounted) {
          setUserRole(normalizarRol(metadataRol));
        }
      } finally {
        if (mounted) {
          setIsReady(true);
        }
      }
    };

    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      if (!mounted) return;
      setSession(initialSession);
      if (initialSession) {
        fetchRole(initialSession);
      } else {
        setIsReady(true);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession) {
        fetchRole(nextSession);
      } else {
        setUserRole(null);
        setIsReady(true);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  if (!isReady) {
    return (
      <SafeAreaProvider>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={getColorRol(userRole)} />
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <NavigationContainer theme={LightTheme}>
        {session ? (
          <MainStack userRole={userRole} session={session} />
        ) : (
          <AuthStack />
        )}
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f8fafc",
  },
});
