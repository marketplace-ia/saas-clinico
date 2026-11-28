import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Modal,
  FlatList,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";

export interface CodigoCIE10 {
  codigo: string;
  descripcion: string;
  capitulo: string;
  area: "medicina" | "psicologia" | "ambas";
}

type FiltroArea = "todos" | "medicina" | "psicologia";

interface SelectorCIE10Props {
  label?: string;
  value: string;
  onChangeText: (valor: string) => void;
  placeholder?: string;
  accentColor?: string;
  isMedico?: boolean;
}

export default function SelectorCIE10({
  label = "Diagnóstico (CIE-10)",
  value,
  onChangeText,
  placeholder = "Ej. J00 - Rinofaringitis aguda",
  accentColor = "#4f46e5",
  isMedico = false,
}: SelectorCIE10Props) {
  const [modalVisible, setModalVisible] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [filtroArea, setFiltroArea] = useState<FiltroArea>(
    isMedico ? "medicina" : "psicologia",
  );
  const [resultados, setResultados] = useState<CodigoCIE10[]>([]);
  const [cargando, setCargando] = useState(false);
  const [errorConsulta, setErrorConsulta] = useState("");

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const consultarCatalogo = useCallback(
    async (termino: string, area: FiltroArea) => {
      setCargando(true);
      setErrorConsulta("");

      try {
        let query = supabase
          .from("catalogo_cie10")
          .select("codigo, descripcion, capitulo, area")
          .eq("activo", true)
          .order("codigo", { ascending: true })
          .limit(50);

        if (area === "medicina") {
          query = query.in("area", ["medicina", "ambas"]);
        } else if (area === "psicologia") {
          query = query.in("area", ["psicologia", "ambas"]);
        }

        const limpio = termino.trim().replace(/,/g, "");
        if (limpio.length > 0) {
          query = query.or(
            `codigo.ilike.%${limpio}%,descripcion.ilike.%${limpio}%`,
          );
        }

        const { data, error } = await query;
        if (error) {
          throw error;
        }

        setResultados((data as CodigoCIE10[]) || []);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : "No se pudo consultar el catálogo CIE-10.";
        setErrorConsulta(msg);
        setResultados([]);
      } finally {
        setCargando(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!modalVisible) return;

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(() => {
      consultarCatalogo(busqueda, filtroArea);
    }, 250);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [modalVisible, busqueda, filtroArea, consultarCatalogo]);

  const abrirBuscador = () => {
    setFiltroArea(isMedico ? "medicina" : "psicologia");
    setBusqueda("");
    setModalVisible(true);
  };

  const seleccionarCodigo = (item: CodigoCIE10) => {
    onChangeText(`${item.codigo} - ${item.descripcion}`);
    setModalVisible(false);
  };

  const usarTextoManual = () => {
    const manual = busqueda.trim();
    if (!manual) return;
    onChangeText(manual);
    setModalVisible(false);
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        <TouchableOpacity
          style={[styles.searchTriggerBtn, { borderColor: accentColor }]}
          onPress={abrirBuscador}
          activeOpacity={0.75}
        >
          <Ionicons name="search-outline" size={13} color={accentColor} />
          <Text style={[styles.searchTriggerText, { color: accentColor }]}>
            Catálogo CIE-10
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.inputWrap}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#94a3b8"
        />
        {value.trim().length > 0 ? (
          <TouchableOpacity
            style={styles.clearBtn}
            onPress={() => onChangeText("")}
          >
            <Ionicons name="close-circle" size={18} color="#94a3b8" />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* MODAL BUSCADOR CIE-10 */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={styles.modalSheet}
          >
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Catálogo CIE-10</Text>
                <Text style={styles.modalSub}>
                  Busca por código (ej. F41.1, J00) o diagnóstico
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setModalVisible(false)}
              >
                <Ionicons name="close" size={22} color="#64748b" />
              </TouchableOpacity>
            </View>

            {/* BARRA DE BÚSQUEDA */}
            <View style={styles.searchBox}>
              <Ionicons name="search" size={18} color="#94a3b8" />
              <TextInput
                style={styles.searchInput}
                value={busqueda}
                onChangeText={setBusqueda}
                placeholder="Ej. ansiedad, migraña, J03, F32..."
                placeholderTextColor="#94a3b8"
                autoFocus
              />
              {busqueda.length > 0 ? (
                <TouchableOpacity onPress={() => setBusqueda("")}>
                  <Ionicons name="close-circle" size={18} color="#94a3b8" />
                </TouchableOpacity>
              ) : null}
            </View>

            {/* FILTROS POR ÁREA */}
            <View style={styles.filterRow}>
              {(
                [
                  { key: "medicina", label: "Medicina" },
                  { key: "psicologia", label: "Salud Mental (F)" },
                  { key: "todos", label: "Todos" },
                ] as const
              ).map((op) => {
                const activo = filtroArea === op.key;
                return (
                  <TouchableOpacity
                    key={op.key}
                    style={[
                      styles.filterChip,
                      activo && {
                        backgroundColor: accentColor,
                        borderColor: accentColor,
                      },
                    ]}
                    onPress={() => setFiltroArea(op.key)}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        activo && { color: "#ffffff" },
                      ]}
                    >
                      {op.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {errorConsulta ? (
              <View style={styles.errorBox}>
                <Ionicons
                  name="alert-circle-outline"
                  size={18}
                  color="#dc2626"
                />
                <Text style={styles.errorText}>{errorConsulta}</Text>
              </View>
            ) : null}

            {cargando ? (
              <ActivityIndicator
                size="large"
                color={accentColor}
                style={{ marginVertical: 32 }}
              />
            ) : (
              <FlatList
                data={resultados}
                keyExtractor={(item) => item.codigo}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                ListEmptyComponent={
                  <View style={styles.emptyBox}>
                    <Ionicons name="search-outline" size={38} color="#cbd5e1" />
                    <Text style={styles.emptyTitle}>
                      No se encontraron coincidencias
                    </Text>
                    <Text style={styles.emptySub}>
                      Prueba con otro término o cambia el filtro a
                      &quot;Todos&quot;.
                    </Text>
                    {busqueda.trim().length > 0 ? (
                      <TouchableOpacity
                        style={[
                          styles.manualBtn,
                          { backgroundColor: accentColor },
                        ]}
                        onPress={usarTextoManual}
                      >
                        <Text style={styles.manualBtnText}>
                          Usar &quot;{busqueda.trim()}&quot; manualmente
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                }
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.resultRow}
                    activeOpacity={0.75}
                    onPress={() => seleccionarCodigo(item)}
                  >
                    <View
                      style={[
                        styles.codeBadge,
                        { backgroundColor: `${accentColor}1A` },
                      ]}
                    >
                      <Text
                        style={[styles.codeBadgeText, { color: accentColor }]}
                      >
                        {item.codigo}
                      </Text>
                    </View>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.resultDesc}>{item.descripcion}</Text>
                      <Text style={styles.resultCap} numberOfLines={1}>
                        {item.capitulo}
                      </Text>
                    </View>
                    <Ionicons
                      name="add-circle-outline"
                      size={21}
                      color={accentColor}
                    />
                  </TouchableOpacity>
                )}
              />
            )}
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginBottom: 14 },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: "800",
    color: "#475569",
    textTransform: "uppercase",
    flex: 1,
    marginRight: 8,
  },
  searchTriggerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1.2,
    backgroundColor: "#ffffff",
  },
  searchTriggerText: { fontSize: 11, fontWeight: "800" },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
    color: "#0f172a",
  },
  clearBtn: { paddingLeft: 8 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.58)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    maxHeight: "86%",
    minHeight: "62%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 14,
  },
  modalTitle: { fontSize: 20, fontWeight: "900", color: "#0f172a" },
  modalSub: { fontSize: 12, color: "#64748b", marginTop: 2, fontWeight: "600" },
  modalCloseBtn: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14.5, color: "#0f172a" },
  filterRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  filterChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
  },
  filterChipText: { fontSize: 12, fontWeight: "800", color: "#475569" },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 12,
    padding: 10,
    marginBottom: 10,
  },
  errorText: { flex: 1, fontSize: 12, color: "#dc2626", fontWeight: "700" },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    gap: 10,
  },
  codeBadge: {
    minWidth: 58,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 9,
    alignItems: "center",
  },
  codeBadgeText: { fontSize: 12, fontWeight: "900" },
  resultDesc: { fontSize: 14, fontWeight: "800", color: "#0f172a" },
  resultCap: { fontSize: 11, color: "#64748b", marginTop: 2 },
  emptyBox: {
    alignItems: "center",
    paddingVertical: 28,
    paddingHorizontal: 16,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#334155",
    marginTop: 10,
  },
  emptySub: {
    fontSize: 12.5,
    color: "#64748b",
    textAlign: "center",
    marginTop: 4,
  },
  manualBtn: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  manualBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
});
