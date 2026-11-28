import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";
type TipoCuenta = "Cuenta de Ahorros" | "Cuenta Corriente";

interface ConfigBancariaScreenProps {
  route: {
    params?: {
      session?: Session | null;
      userRole?: RolUsuario | null;
    };
  };
  navigation: {
    goBack: () => void;
  };
}

const BANCOS_SUGERIDOS = [
  "Banco Pichincha",
  "Banco Guayaquil",
  "Produbanco",
  "Banco del Pacífico",
  "Banco Internacional",
  "Cooperativa JEP",
];

const TIPOS_CUENTA: TipoCuenta[] = ["Cuenta de Ahorros", "Cuenta Corriente"];

export default function ConfigBancariaScreen({
  route,
  navigation,
}: ConfigBancariaScreenProps) {
  const sessionParam = route.params?.session ?? null;
  const userRole: RolUsuario = route.params?.userRole ?? "psicologo";
  const isMedico = userRole === "medico";
  const accentColor = isMedico ? "#0d9488" : "#4f46e5";
  const softBgColor = isMedico ? "#ccfbf1" : "#e0e7ff";

  const isFocused = useIsFocused();

  const [userId, setUserId] = useState<string | null>(
    sessionParam?.user?.id ?? null,
  );
  const [registroPsicoId, setRegistroPsicoId] = useState<string | null>(null);
  const [tieneRegistroMedico, setTieneRegistroMedico] = useState(false);

  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  // Formulario
  const [banco, setBanco] = useState("");
  const [tipoCuenta, setTipoCuenta] = useState<TipoCuenta>("Cuenta de Ahorros");
  const [numeroCuenta, setNumeroCuenta] = useState("");
  const [titular, setTitular] = useState("");
  const [identificacion, setIdentificacion] = useState("");
  const [correoPagos, setCorreoPagos] = useState("");

  const cargarConfiguracion = useCallback(async () => {
    try {
      let currentSession = sessionParam;
      if (!currentSession?.user?.id) {
        const { data } = await supabase.auth.getSession();
        currentSession = data.session;
      }

      if (!currentSession?.user?.id) {
        setCargando(false);
        setRefreshing(false);
        return;
      }

      const uid = currentSession.user.id;
      setUserId(uid);

      if (isMedico) {
        const { data, error } = await supabase
          .from("configuracion_bancaria_medico")
          .select("*")
          .eq("medico_id", uid)
          .maybeSingle();

        if (!error && data) {
          setTieneRegistroMedico(true);
          setBanco(String(data.banco || ""));
          setTipoCuenta(
            data.tipo_cuenta === "Cuenta Corriente"
              ? "Cuenta Corriente"
              : "Cuenta de Ahorros",
          );
          setNumeroCuenta(String(data.numero_cuenta || ""));
          setTitular(String(data.titular || ""));
          setIdentificacion(String(data.identificacion || ""));
          setCorreoPagos(String(data.correo_pagos || ""));
        } else if (currentSession.user.email) {
          setCorreoPagos((prev) => prev || currentSession?.user?.email || "");
        }
      } else {
        const { data, error } = await supabase
          .from("configuracion_bancaria_psicologo")
          .select("*")
          .eq("psicologo_id", uid)
          .maybeSingle();

        if (!error && data) {
          setRegistroPsicoId(String(data.id));
          setBanco(String(data.banco || ""));
          setTipoCuenta(
            data.tipo_cuenta === "Cuenta Corriente"
              ? "Cuenta Corriente"
              : "Cuenta de Ahorros",
          );
          setNumeroCuenta(String(data.numero_cuenta || ""));
          setTitular(String(data.titular || ""));
          setIdentificacion(String(data.identificacion || ""));
          setCorreoPagos(String(data.correo_pagos || ""));
        } else if (currentSession.user.email) {
          setCorreoPagos((prev) => prev || currentSession?.user?.email || "");
        }
      }
    } catch (error) {
      console.error("Error cargando configuración bancaria:", error);
    } finally {
      setCargando(false);
      setRefreshing(false);
    }
  }, [sessionParam, isMedico]);

  useEffect(() => {
    if (isFocused) {
      cargarConfiguracion();
    }
  }, [isFocused, cargarConfiguracion]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarConfiguracion();
  };

  const guardarConfiguracion = async () => {
    if (!userId) {
      Alert.alert("Sesión no disponible", "Vuelve a iniciar sesión.");
      return;
    }

    if (
      !banco.trim() ||
      !numeroCuenta.trim() ||
      !titular.trim() ||
      !identificacion.trim()
    ) {
      Alert.alert(
        "Campos incompletos",
        "Completa el banco, número de cuenta, titular e identificación (Cédula o RUC).",
      );
      return;
    }

    setGuardando(true);
    try {
      const ahoraIso = new Date().toISOString();

      if (isMedico) {
        const { error } = tieneRegistroMedico
          ? await supabase
              .from("configuracion_bancaria_medico")
              .update({
                banco: banco.trim(),
                tipo_cuenta: tipoCuenta,
                numero_cuenta: numeroCuenta.trim(),
                titular: titular.trim(),
                identificacion: identificacion.trim(),
                correo_pagos: correoPagos.trim() || null,
                updated_at: ahoraIso,
              })
              .eq("medico_id", userId)
          : await supabase.from("configuracion_bancaria_medico").upsert(
              {
                medico_id: userId,
                banco: banco.trim(),
                tipo_cuenta: tipoCuenta,
                numero_cuenta: numeroCuenta.trim(),
                titular: titular.trim(),
                identificacion: identificacion.trim(),
                correo_pagos: correoPagos.trim() || null,
                updated_at: ahoraIso,
              },
              { onConflict: "medico_id" },
            );

        if (error) throw error;
        setTieneRegistroMedico(true);
      } else if (registroPsicoId) {
        const { error } = await supabase
          .from("configuracion_bancaria_psicologo")
          .update({
            banco: banco.trim(),
            tipo_cuenta: tipoCuenta,
            numero_cuenta: numeroCuenta.trim(),
            titular: titular.trim(),
            identificacion: identificacion.trim(),
            correo_pagos: correoPagos.trim() || null,
            actualizado_en: ahoraIso,
          })
          .eq("id", registroPsicoId);

        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("configuracion_bancaria_psicologo")
          .insert([
            {
              psicologo_id: userId,
              banco: banco.trim(),
              tipo_cuenta: tipoCuenta,
              numero_cuenta: numeroCuenta.trim(),
              titular: titular.trim(),
              identificacion: identificacion.trim(),
              correo_pagos: correoPagos.trim() || null,
              actualizado_en: ahoraIso,
            },
          ])
          .select("id")
          .single();

        if (error) throw error;
        if (data?.id) setRegistroPsicoId(String(data.id));
      }

      Alert.alert(
        "Cuenta guardada",
        "Tus datos bancarios ya están activos para recibir transferencias de tus pacientes.",
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message ||
            "No se pudo guardar la configuración bancaria.";
      Alert.alert("Error al guardar", msg);
    } finally {
      setGuardando(false);
    }
  };

  const copiarResumenCuenta = async () => {
    if (!banco.trim() || !numeroCuenta.trim()) {
      Alert.alert("Sin datos", "Completa tu banco y número de cuenta primero.");
      return;
    }

    const resumen = [
      `Datos para transferencia:`,
      `Banco: ${banco.trim()}`,
      `Tipo: ${tipoCuenta}`,
      `Cuenta: ${numeroCuenta.trim()}`,
      `Titular: ${titular.trim() || "—"}`,
      `C.I. / RUC: ${identificacion.trim() || "—"}`,
      correoPagos.trim() ? `Correo: ${correoPagos.trim()}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    await Clipboard.setStringAsync(resumen);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  if (cargando) {
    return (
      <SafeAreaView style={styles.centerBox}>
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color={accentColor} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {/* HEADER */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="arrow-back" size={22} color="#0f172a" />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Cuenta Bancaria</Text>
            <Text style={styles.headerSub}>Recaudación directa de citas</Text>
          </View>

          <TouchableOpacity
            style={[
              styles.saveHeaderBtn,
              { backgroundColor: accentColor },
              guardando && { opacity: 0.65 },
            ]}
            onPress={guardarConfiguracion}
            disabled={guardando}
          >
            {guardando ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text style={styles.saveHeaderText}>Guardar</Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={accentColor}
            />
          }
        >
          {/* VISTA PREVIA TIPO TARJETA */}
          <View style={[styles.previewCard, { backgroundColor: accentColor }]}>
            <View style={styles.previewTop}>
              <View style={styles.previewBadge}>
                <Ionicons name="business-outline" size={14} color="#ffffff" />
                <Text style={styles.previewBadgeText}>
                  {banco.trim() || "Tu Institución Financiera"}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.copyChip}
                onPress={copiarResumenCuenta}
              >
                <Ionicons
                  name={copiado ? "checkmark" : "copy-outline"}
                  size={14}
                  color={accentColor}
                />
                <Text style={[styles.copyChipText, { color: accentColor }]}>
                  {copiado ? "Copiado" : "Copiar"}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.previewAccountNumber}>
              {numeroCuenta.trim() || "0000 0000 0000"}
            </Text>

            <View style={styles.previewBottom}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.previewMiniLabel}>TITULAR</Text>
                <Text style={styles.previewMiniValue} numberOfLines={1}>
                  {titular.trim() || "Nombre del titular"}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={styles.previewMiniLabel}>
                  {tipoCuenta.toUpperCase()}
                </Text>
                <Text style={styles.previewMiniValue}>
                  {identificacion.trim() || "C.I. / RUC"}
                </Text>
              </View>
            </View>
          </View>

          {/* BANNER INFORMATIVO */}
          <View style={[styles.infoBanner, { backgroundColor: softBgColor }]}>
            <Ionicons
              name="information-circle-outline"
              size={20}
              color={accentColor}
            />
            <Text style={[styles.infoBannerText, { color: "#0f172a" }]}>
              Estos datos se muestran a tus pacientes al reservar desde tu
              perfil público para que realicen el pago directo a tu cuenta.
            </Text>
          </View>

          {/* FORMULARIO */}
          <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>Datos de la Cuenta</Text>

            <Text style={styles.label}>Institución Financiera *</Text>
            <TextInput
              style={styles.input}
              value={banco}
              onChangeText={setBanco}
              placeholder="Ej. Banco Pichincha"
              placeholderTextColor="#94a3b8"
            />

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsScroll}
            >
              {BANCOS_SUGERIDOS.map((b) => {
                const activo = banco.trim().toLowerCase() === b.toLowerCase();
                return (
                  <TouchableOpacity
                    key={b}
                    style={[
                      styles.bankChip,
                      activo && {
                        backgroundColor: accentColor,
                        borderColor: accentColor,
                      },
                    ]}
                    onPress={() => setBanco(b)}
                  >
                    <Text
                      style={[
                        styles.bankChipText,
                        activo && { color: "#ffffff" },
                      ]}
                    >
                      {b}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={[styles.label, { marginTop: 14 }]}>
              Tipo de Cuenta *
            </Text>
            <View style={styles.tipoRow}>
              {TIPOS_CUENTA.map((tipo) => {
                const activo = tipoCuenta === tipo;
                return (
                  <TouchableOpacity
                    key={tipo}
                    style={[
                      styles.tipoBtn,
                      activo && {
                        backgroundColor: accentColor,
                        borderColor: accentColor,
                      },
                    ]}
                    onPress={() => setTipoCuenta(tipo)}
                  >
                    <Text
                      style={[
                        styles.tipoBtnText,
                        activo && { color: "#ffffff" },
                      ]}
                    >
                      {tipo}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>Número de Cuenta *</Text>
            <TextInput
              style={styles.input}
              value={numeroCuenta}
              onChangeText={setNumeroCuenta}
              keyboardType="number-pad"
              placeholder="Ej. 2204567890"
              placeholderTextColor="#94a3b8"
            />

            <Text style={styles.label}>Nombre del Titular *</Text>
            <TextInput
              style={styles.input}
              value={titular}
              onChangeText={setTitular}
              placeholder="Nombre completo o razón social"
              placeholderTextColor="#94a3b8"
            />

            <Text style={styles.label}>Cédula o RUC del Titular *</Text>
            <TextInput
              style={styles.input}
              value={identificacion}
              onChangeText={setIdentificacion}
              keyboardType="number-pad"
              placeholder="Ej. 1002345678001"
              placeholderTextColor="#94a3b8"
            />

            <Text style={styles.label}>
              Correo para Notificación de Transferencias
            </Text>
            <TextInput
              style={[styles.input, { marginBottom: 0 }]}
              value={correoPagos}
              onChangeText={setCorreoPagos}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholder="pagos@consultorio.com"
              placeholderTextColor="#94a3b8"
            />
          </View>

          <TouchableOpacity
            style={[
              styles.bottomSaveBtn,
              { backgroundColor: accentColor },
              guardando && { opacity: 0.65 },
            ]}
            onPress={guardarConfiguracion}
            disabled={guardando}
            activeOpacity={0.85}
          >
            {guardando ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <>
                <Ionicons name="save-outline" size={20} color="#ffffff" />
                <Text style={styles.bottomSaveText}>
                  Guardar Datos Bancarios
                </Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#ffffff" },
  container: { flex: 1, backgroundColor: "#f8fafc" },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f8fafc",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    justifyContent: "center",
    alignItems: "center",
  },
  headerCenter: { flex: 1, alignItems: "center", paddingHorizontal: 8 },
  headerTitle: { fontSize: 17, fontWeight: "900", color: "#0f172a" },
  headerSub: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748b",
    marginTop: 1,
  },
  saveHeaderBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    minWidth: 74,
    alignItems: "center",
  },
  saveHeaderText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  scrollContent: { padding: 20, paddingBottom: 50, gap: 16 },
  previewCard: {
    borderRadius: 22,
    padding: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 10,
    elevation: 5,
  },
  previewTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 18,
  },
  previewBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  previewBadgeText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  copyChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  copyChipText: { fontSize: 11, fontWeight: "800" },
  previewAccountNumber: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: 1.5,
    marginBottom: 18,
  },
  previewBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  previewMiniLabel: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  previewMiniValue: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "800",
    marginTop: 2,
  },
  infoBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 14,
    borderRadius: 14,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    lineHeight: 18,
  },
  formCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 14,
  },
  label: {
    fontSize: 11,
    fontWeight: "800",
    color: "#475569",
    textTransform: "uppercase",
    marginBottom: 6,
  },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#0f172a",
    marginBottom: 14,
  },
  chipsScroll: { gap: 8, paddingVertical: 2 },
  bankChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  bankChipText: { fontSize: 12, fontWeight: "700", color: "#475569" },
  tipoRow: { flexDirection: "row", gap: 10, marginBottom: 14 },
  tipoBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
    alignItems: "center",
  },
  tipoBtnText: { fontSize: 13, fontWeight: "700", color: "#475569" },
  bottomSaveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
    borderRadius: 16,
  },
  bottomSaveText: { color: "#ffffff", fontSize: 16, fontWeight: "900" },
});
