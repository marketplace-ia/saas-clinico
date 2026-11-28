import React from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";

import { useAuth } from "../context/AuthContext";
import { COLORS, getRoleAccent } from "../lib/theme";

// Pantallas existentes
import LoginScreen from "../screens/LoginScreen";
import DashboardScreen from "../screens/DashboardScreen";
import AgendaScreen from "../screens/AgendaScreen";
import PacientesScreen from "../screens/PacientesScreen";
import FinancialScreen from "../screens/FinancialScreen";
import ComunidadScreen from "../screens/ComunidadScreen";
import PatientDashboardScreen from "../screens/PatientDashboardScreen";
import NewAppointmentScreen from "../screens/NewAppointmentScreen";
import HistoriaClinicaScreen from "../screens/HistoriaClinicaScreen";
import PatientDetailsScreen from "../screens/PatientDetailsScreen";

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const ClinesferaTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: COLORS.background,
    card: COLORS.surface,
    text: COLORS.textPrimary,
    border: COLORS.border,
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
  height: 66,
  paddingBottom: 10,
  paddingTop: 8,
};

function ProfessionalTabs() {
  const { session, role } = useAuth();
  const accent = getRoleAccent(role);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: accent,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarStyle: TAB_BAR_STYLE,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
        tabBarIcon: ({ focused, color }) => {
          let iconName: keyof typeof Ionicons.glyphMap = "ellipse";
          if (route.name === "Inicio")
            iconName = focused ? "grid" : "grid-outline";
          else if (route.name === "Agenda")
            iconName = focused ? "calendar" : "calendar-outline";
          else if (route.name === "Pacientes")
            iconName = focused ? "people" : "people-outline";
          else if (route.name === "Finanzas")
            iconName = focused ? "wallet" : "wallet-outline";
          else if (route.name === "Comunidad")
            iconName = focused ? "earth" : "earth-outline";
          return <Ionicons name={iconName} size={23} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="Inicio"
        component={DashboardScreen}
        initialParams={{ session }}
      />
      <Tab.Screen
        name="Agenda"
        component={AgendaScreen}
        initialParams={{ session }}
      />
      <Tab.Screen
        name="Pacientes"
        component={PacientesScreen}
        initialParams={{ session }}
      />
      <Tab.Screen
        name="Finanzas"
        component={FinancialScreen}
        initialParams={{ session }}
      />
      <Tab.Screen
        name="Comunidad"
        component={ComunidadScreen}
        initialParams={{ session }}
      />
    </Tab.Navigator>
  );
}

function PatientTabs() {
  const { session, role } = useAuth();
  const accent = getRoleAccent(role);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: accent,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarStyle: TAB_BAR_STYLE,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
        tabBarIcon: ({ focused, color }) => {
          let iconName: keyof typeof Ionicons.glyphMap = "ellipse";
          if (route.name === "MiPortal")
            iconName = focused ? "heart" : "heart-outline";
          else if (route.name === "Comunidad")
            iconName = focused ? "earth" : "earth-outline";
          return <Ionicons name={iconName} size={23} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="MiPortal"
        options={{ title: "Mi Portal" }}
        component={PatientDashboardScreen}
        initialParams={{ session }}
      />
      <Tab.Screen
        name="Comunidad"
        component={ComunidadScreen}
        initialParams={{ session }}
      />
    </Tab.Navigator>
  );
}

function SecretaryTabs() {
  const { session, role } = useAuth();
  const accent = getRoleAccent(role);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: accent,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarStyle: TAB_BAR_STYLE,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
        tabBarIcon: ({ focused, color }) => {
          let iconName: keyof typeof Ionicons.glyphMap = "ellipse";
          if (route.name === "Citas")
            iconName = focused ? "calendar" : "calendar-outline";
          else if (route.name === "Directorio")
            iconName = focused ? "people" : "people-outline";
          else if (route.name === "Recaudacion")
            iconName = focused ? "cash" : "cash-outline";
          return <Ionicons name={iconName} size={23} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="Citas"
        component={AgendaScreen}
        initialParams={{ session }}
      />
      <Tab.Screen
        name="Directorio"
        component={PacientesScreen}
        initialParams={{ session }}
      />
      <Tab.Screen
        name="Recaudacion"
        options={{ title: "Recaudación" }}
        component={FinancialScreen}
        initialParams={{ session }}
      />
    </Tab.Navigator>
  );
}

function PublicStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Login" component={LoginScreen} />
    </Stack.Navigator>
  );
}

function AppStack() {
  const { role } = useAuth();
  const accent = getRoleAccent(role);

  const TabsComponent =
    role === "paciente"
      ? PatientTabs
      : role === "secretaria"
        ? SecretaryTabs
        : ProfessionalTabs;

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="MainTabs" component={TabsComponent} />
      <Stack.Screen
        name="NuevaCita"
        component={NewAppointmentScreen}
        options={{
          headerShown: true,
          headerTitle: "Agendar Cita",
          headerBackTitle: "Volver",
          headerTintColor: accent,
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
    </Stack.Navigator>
  );
}

export default function RootNavigator() {
  const { session, isReady, role } = useAuth();

  if (!isReady) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={getRoleAccent(role)} />
      </View>
    );
  }

  return (
    <NavigationContainer theme={ClinesferaTheme}>
      {session ? <AppStack /> : <PublicStack />}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.background,
  },
});
