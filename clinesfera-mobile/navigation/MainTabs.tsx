import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";

// Importamos las pantallas
import DashboardScreen from "../screens/DashboardScreen";
import PacientesScreen from "../screens/PacientesScreen";
import ComunidadScreen from "../screens/ComunidadScreen";

const Tab = createBottomTabNavigator();

export default function MainTabs({ route }: any) {
  // Recibimos la sesión de forma segura y se la pasaremos a todas las pestañas
  const { session } = route.params;

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarIcon: ({ focused, color, size }) => {
          let iconName = "ellipse"; // icono por defecto de seguridad

          if (route.name === "Agenda") {
            iconName = focused ? "calendar" : "calendar-outline";
          } else if (route.name === "Pacientes") {
            iconName = focused ? "people" : "people-outline";
          } else if (route.name === "Comunidad") {
            iconName = focused ? "earth" : "earth-outline";
          }

          // Cast a "any" para evitar errores estrictos de TypeScript con Ionicons
          return <Ionicons name={iconName as any} size={26} color={color} />;
        },
        tabBarActiveTintColor: "#4f46e5", // índigo premium (clicado)
        tabBarInactiveTintColor: "#94a3b8", // gris pizarra (inactivo)
        tabBarStyle: {
          backgroundColor: "#ffffff",
          borderTopWidth: 1,
          borderTopColor: "#f1f5f9",
          elevation: 10,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: 0.05,
          shadowRadius: 10,
          height: 65, // Un poco más alto para facilitar el toque (UX)
          paddingBottom: 10,
          paddingTop: 8,
        },
        tabBarLabelStyle: { fontSize: 12, fontWeight: "700" },
      })}
    >
      <Tab.Screen
        name="Agenda"
        component={DashboardScreen}
        initialParams={{ session }}
      />
      <Tab.Screen
        name="Pacientes"
        component={PacientesScreen}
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
