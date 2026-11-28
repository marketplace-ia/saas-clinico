import React, { useEffect, useState, useMemo, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Modal,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";

interface Profesional {
  id: string;
  nombre_completo: string;
  especialidad: string;
  ciudad: string;
  modalidad: string;
  precio_consulta: number;
  color_marca: string;
  rol: "medico" | "psicologo";
  bio?: string;
}

type FiltroRol = "todos" | "psicologo" | "medico";
type PresupuestoOpcion = "bajo" | "medio" | "alto";

interface DirectorioScreenProps {
  navigation: {
    goBack: () => void;
    canGoBack: () => boolean;
    navigate: (screen: string, params?: Record<string, unknown>) => void;
  };
}

export default function DirectorioScreen({
  navigation,
}: DirectorioScreenProps) {
  const [profesionales, setProfesionales] = useState<Profesional[]>([]);
  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filtros
  const [busqueda, setBusqueda] = useState("");
  const [filtroRol, setFiltroRol] = useState<FiltroRol>("todos");
  const [filtroCiudad, setFiltroCiudad] = useState("Todas");
  const [filtroEspecialidad, setFiltroEspecialidad] = useState("Todas");

  // SmartMatch
  const [modalSmartMatch, setModalSmartMatch] = useState(false);
  const [pasoMatch, setPasoMatch] = useState(1);
  const [matchRespuestas, setMatchRespuestas] = useState({
    paraQuien: "",
    sintoma: "",
    presupuesto: "",
  });
  const [matchResultados, setMatchResultados] = useState<Profesional[]>([]);

  const cargarDirectorio = useCallback(async () => {
    try {
      const [resPsicos, resMedicos] = await Promise.all([
        supabase
          .from("perfil_psicologo")
          .select(
            "psicologo_id, nombres, apellidos, nombre_comercial, especialidad, ciudad, modalidad, precio_consulta, color_marca, bio",
          )
          .eq("estado_verificacion", "aprobado"),
        supabase
          .from("perfil_medico")
          .select(
            "medico_id, nombres, apellidos, nombre_comercial, especialidad, ciudad, modalidad, precio_consulta, color_marca, bio",
          )
          .eq("estado_verificacion", "aprobado"),
      ]);

      const listaCombinada: Profesional[] = [];

      if (!resPsicos.error && resPsicos.data) {
        resPsicos.data.forEach((p) => {
          const nombre =
            p.nombre_comercial?.trim() ||
            `${p.nombres || ""} ${p.apellidos || ""}`.trim() ||
            "Psicólogo";
          listaCombinada.push({
            id: p.psicologo_id,
            nombre_completo: nombre,
            especialidad: p.especialidad || "Psicología",
            ciudad: p.ciudad || "Online",
            modalidad: p.modalidad || "Ambas",
            precio_consulta: Number(p.precio_consulta) || 0,
            color_marca: p.color_marca || "#4f46e5",
            rol: "psicologo",
            bio: p.bio || undefined,
          });
        });
      }

      if (!resMedicos.error && resMedicos.data) {
        resMedicos.data.forEach((m) => {
          const nombrePersonal =
            `${m.nombres || ""} ${m.apellidos || ""}`.trim();
          let nombreFinal = m.nombre_comercial?.trim() || nombrePersonal;
          if (!nombreFinal) {
            nombreFinal = "Médico Especialista";
          } else if (
            !m.nombre_comercial?.trim() &&
            !nombreFinal.toLowerCase().startsWith("dr.") &&
            !nombreFinal.toLowerCase().startsWith("dra.")
          ) {
            nombreFinal = `Dr. ${nombreFinal}`;
          }

          listaCombinada.push({
            id: m.medico_id,
            nombre_completo: nombreFinal,
            especialidad: m.especialidad || "Medicina General",
            ciudad: m.ciudad || "Online",
            modalidad: m.modalidad || "Ambas",
            precio_consulta: Number(m.precio_consulta) || 0,
            color_marca: m.color_marca || "#0d9488",
            rol: "medico",
            bio: m.bio || undefined,
          });
        });
      }

      listaCombinada.sort((a, b) =>
        a.nombre_completo.localeCompare(b.nombre_completo, "es"),
      );
      setProfesionales(listaCombinada);
    } catch (error) {
      console.error("Error cargando directorio móvil:", error);
    } finally {
      setCargando(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    cargarDirectorio();
  }, [cargarDirectorio]);

  const onRefresh = () => {
    setRefreshing(true);
    cargarDirectorio();
  };

  const ciudades = useMemo(
    () => [
      "Todas",
      ...Array.from(
        new Set(profesionales.map((p) => p.ciudad).filter(Boolean)),
      ).sort(),
    ],
    [profesionales],
  );

  const especialidades = useMemo(
    () => [
      "Todas",
      ...Array.from(
        new Set(profesionales.map((p) => p.especialidad).filter(Boolean)),
      ).sort(),
    ],
    [profesionales],
  );

  const filtrados = useMemo(() => {
    let resultado = profesionales;

    if (filtroRol !== "todos") {
      resultado = resultado.filter((p) => p.rol === filtroRol);
    }
    if (busqueda.trim()) {
      const q = busqueda.trim().toLowerCase();
      resultado = resultado.filter(
        (p) =>
          p.nombre_completo.toLowerCase().includes(q) ||
          p.especialidad.toLowerCase().includes(q) ||
          p.ciudad.toLowerCase().includes(q),
      );
    }
    if (filtroCiudad !== "Todas") {
      resultado = resultado.filter((p) => p.ciudad === filtroCiudad);
    }
    if (filtroEspecialidad !== "Todas") {
      resultado = resultado.filter(
        (p) => p.especialidad === filtroEspecialidad,
      );
    }

    return resultado;
  }, [profesionales, filtroRol, busqueda, filtroCiudad, filtroEspecialidad]);

  const ejecutarSmartMatch = (presupuestoSeleccionado: PresupuestoOpcion) => {
    setMatchRespuestas((prev) => ({
      ...prev,
      presupuesto: presupuestoSeleccionado,
    }));

    let posibles = [...profesionales];

    if (
      matchRespuestas.sintoma === "Problemas Físicos" ||
      matchRespuestas.sintoma === "Dudas Médicas"
    ) {
      const soloMedicos = posibles.filter((p) => p.rol === "medico");
      if (soloMedicos.length > 0) posibles = soloMedicos;
    } else if (
      [
        "Ansiedad o Estrés",
        "Tristeza / Depresión",
        "Problemas de Pareja",
        "Duelo",
      ].includes(matchRespuestas.sintoma)
    ) {
      const soloPsicos = posibles.filter((p) => p.rol === "psicologo");
      if (soloPsicos.length > 0) posibles = soloPsicos;
    }

    let porPresupuesto = posibles;
    if (presupuestoSeleccionado === "bajo") {
      porPresupuesto = posibles.filter((p) => p.precio_consulta <= 30);
    } else if (presupuestoSeleccionado === "medio") {
      porPresupuesto = posibles.filter(
        (p) => p.precio_consulta > 30 && p.precio_consulta <= 60,
      );
    } else if (presupuestoSeleccionado === "alto") {
      porPresupuesto = posibles.filter((p) => p.precio_consulta > 60);
    }

    const candidatos = porPresupuesto.length > 0 ? porPresupuesto : posibles;
    const top3 = [...candidatos].sort(() => 0.5 - Math.random()).slice(0, 3);

    setMatchResultados(top3);
    setPasoMatch(4);
  };

  const abrirPerfil = (profesionalId: string) => {
    setModalSmartMatch(false);
    navigation.navigate("PerfilPublico", { profesionalId });
  };

  const renderProfesional = ({ item }: { item: Profesional }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.82}
      onPress={() => abrirPerfil(item.id)}
    >
      <View style={[styles.cardBanner, { backgroundColor: item.color_marca }]}>
        <View style={styles.rolBadge}>
          <Text style={styles.rolBadgeText}>
            {item.rol === "medico" ? "Médico" : "Psicólogo"}
          </Text>
        </View>
      </View>

      <View style={styles.cardBody}>
        <View style={styles.avatarCircle}>
          <Text style={[styles.avatarLetter, { color: item.color_marca }]}>
            {item.nombre_completo.charAt(0).toUpperCase()}
          </Text>
        </View>

        <Text style={styles.cardName} numberOfLines={1}>
          {item.nombre_completo}
        </Text>
        <Text style={[styles.cardSpecialty, { color: item.color_marca }]}>
          {item.especialidad}
        </Text>

        {item.bio ? (
          <Text style={styles.cardBio} numberOfLines={2}>
            {item.bio}
          </Text>
        ) : null}

        <View style={styles.cardFooter}>
          <View>
            <Text style={styles.footerLabel}>CONSULTA</Text>
            <Text style={styles.footerPrice}>
              {item.precio_consulta > 0
                ? `$${item.precio_consulta} USD`
                : "Consultar"}
            </Text>
          </View>
          <View style={styles.footerRight}>
            <Text style={styles.footerLabel}>MODALIDAD • {item.ciudad}</Text>
            <Text style={styles.footerModality}>{item.modalidad}</Text>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="light-content" />
      <View style={styles.container}>
        {/* HEADER OSCURO TIPO MARKETPLACE */}
        <View style={styles.heroHeader}>
          <View style={styles.topNavRow}>
            {navigation.canGoBack() ? (
              <TouchableOpacity
                style={styles.backBtn}
                onPress={() => navigation.goBack()}
              >
                <Ionicons name="arrow-back" size={20} color="#ffffff" />
                <Text style={styles.backBtnText}>Volver</Text>
              </TouchableOpacity>
            ) : (
              <View />
            )}
            <Text style={styles.countText}>
              {filtrados.length} especialista(s)
            </Text>
          </View>

          <Text style={styles.heroTitle}>Directorio Clínico</Text>
          <Text style={styles.heroSubtitle}>
            Médicos y psicólogos verificados listos para atenderte
          </Text>

          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color="#94a3b8" />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar por nombre, especialidad o ciudad..."
              placeholderTextColor="#94a3b8"
              value={busqueda}
              onChangeText={setBusqueda}
            />
            {busqueda.length > 0 && (
              <TouchableOpacity onPress={() => setBusqueda("")}>
                <Ionicons name="close-circle" size={18} color="#94a3b8" />
              </TouchableOpacity>
            )}
          </View>
        </View>

        <FlatList
          data={filtrados}
          keyExtractor={(item) => item.id}
          renderItem={renderProfesional}
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#4f46e5"
            />
          }
          ListHeaderComponent={
            <View style={{ marginBottom: 16 }}>
              {/* BANNER SMARTMATCH */}
              <TouchableOpacity
                style={styles.smartMatchBanner}
                activeOpacity={0.88}
                onPress={() => {
                  setMatchRespuestas({
                    paraQuien: "",
                    sintoma: "",
                    presupuesto: "",
                  });
                  setPasoMatch(1);
                  setModalSmartMatch(true);
                }}
              >
                <View style={{ flex: 1, marginRight: 12 }}>
                  <Text style={styles.smartMatchTag}>ASISTENTE CLÍNICO</Text>
                  <Text style={styles.smartMatchTitle}>
                    ¿No sabes a quién elegir?
                  </Text>
                  <Text style={styles.smartMatchSub}>
                    Responde 3 preguntas y SmartMatch te recomienda el top 3.
                  </Text>
                </View>
                <View style={styles.smartMatchCta}>
                  <Ionicons name="sparkles" size={18} color="#4f46e5" />
                  <Text style={styles.smartMatchCtaText}>Iniciar</Text>
                </View>
              </TouchableOpacity>

              {/* TABS DE PROFESIÓN */}
              <View style={styles.rolTabsRow}>
                {(
                  [
                    { key: "todos", label: "Todos" },
                    { key: "psicologo", label: "Psicólogos" },
                    { key: "medico", label: "Médicos" },
                  ] as const
                ).map((t) => {
                  const activo = filtroRol === t.key;
                  return (
                    <TouchableOpacity
                      key={t.key}
                      style={[
                        styles.rolTabBtn,
                        activo && styles.rolTabBtnActive,
                      ]}
                      onPress={() => setFiltroRol(t.key)}
                    >
                      <Text
                        style={[
                          styles.rolTabText,
                          activo && styles.rolTabTextActive,
                        ]}
                      >
                        {t.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* CHIPS DE ESPECIALIDAD */}
              {especialidades.length > 2 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsScroll}
                >
                  {especialidades.map((esp) => {
                    const activo = filtroEspecialidad === esp;
                    return (
                      <TouchableOpacity
                        key={esp}
                        style={[styles.chip, activo && styles.chipActive]}
                        onPress={() => setFiltroEspecialidad(esp)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            activo && styles.chipTextActive,
                          ]}
                        >
                          {esp === "Todas" ? "Todas las especialidades" : esp}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}

              {/* CHIPS DE CIUDAD */}
              {ciudades.length > 2 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={[styles.chipsScroll, { marginTop: 8 }]}
                >
                  {ciudades.map((ciu) => {
                    const activo = filtroCiudad === ciu;
                    return (
                      <TouchableOpacity
                        key={ciu}
                        style={[styles.chip, activo && styles.chipActiveTeal]}
                        onPress={() => setFiltroCiudad(ciu)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            activo && styles.chipTextActive,
                          ]}
                        >
                          {ciu === "Todas" ? "Todas las ciudades" : ciu}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          }
          ListEmptyComponent={
            cargando ? (
              <ActivityIndicator
                size="large"
                color="#4f46e5"
                style={{ marginTop: 48 }}
              />
            ) : (
              <View style={styles.emptyBox}>
                <Ionicons name="search-outline" size={48} color="#cbd5e1" />
                <Text style={styles.emptyTitle}>Sin coincidencias</Text>
                <Text style={styles.emptySub}>
                  Prueba ajustando los filtros de profesión, ciudad o búsqueda.
                </Text>
              </View>
            )
          }
        />

        {/* MODAL SMARTMATCH */}
        <Modal
          visible={modalSmartMatch}
          animationType="slide"
          transparent
          onRequestClose={() => setModalSmartMatch(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${(pasoMatch / 4) * 100}%` },
                  ]}
                />
              </View>

              <View style={styles.modalHeader}>
                <Text style={styles.modalStepLabel}>
                  SmartMatch • Paso {pasoMatch} de 4
                </Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setModalSmartMatch(false)}
                >
                  <Ionicons name="close" size={20} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                {pasoMatch === 1 && (
                  <View>
                    <Text style={styles.matchQuestion}>
                      ¿Para quién es la consulta?
                    </Text>
                    {[
                      "Para mí (Adulto)",
                      "Para un adolescente",
                      "Para un niño",
                      "Terapia de Pareja",
                    ].map((op) => (
                      <TouchableOpacity
                        key={op}
                        style={styles.matchOptionBtn}
                        onPress={() => {
                          setMatchRespuestas((p) => ({ ...p, paraQuien: op }));
                          setPasoMatch(2);
                        }}
                      >
                        <Text style={styles.matchOptionText}>{op}</Text>
                        <Ionicons
                          name="chevron-forward"
                          size={18}
                          color="#94a3b8"
                        />
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {pasoMatch === 2 && (
                  <View>
                    <Text style={styles.matchQuestion}>
                      ¿Cuál es el motivo principal?
                    </Text>
                    {[
                      "Ansiedad o Estrés",
                      "Tristeza / Depresión",
                      "Problemas Físicos",
                      "Dudas Médicas",
                      "Problemas de Pareja",
                      "Desarrollo Personal",
                      "Duelo",
                      "Otro motivo",
                    ].map((op) => (
                      <TouchableOpacity
                        key={op}
                        style={styles.matchOptionBtn}
                        onPress={() => {
                          setMatchRespuestas((p) => ({ ...p, sintoma: op }));
                          setPasoMatch(3);
                        }}
                      >
                        <Text style={styles.matchOptionText}>{op}</Text>
                        <Ionicons
                          name="chevron-forward"
                          size={18}
                          color="#94a3b8"
                        />
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {pasoMatch === 3 && (
                  <View>
                    <Text style={styles.matchQuestion}>
                      ¿Cuál es tu presupuesto por sesión?
                    </Text>
                    {(
                      [
                        { key: "bajo", label: "Menos de $30 USD" },
                        { key: "medio", label: "Entre $30 y $60 USD" },
                        { key: "alto", label: "Más de $60 USD" },
                      ] as const
                    ).map((op) => (
                      <TouchableOpacity
                        key={op.key}
                        style={styles.matchOptionBtn}
                        onPress={() => ejecutarSmartMatch(op.key)}
                      >
                        <Text style={styles.matchOptionText}>{op.label}</Text>
                        <Ionicons
                          name="sparkles-outline"
                          size={18}
                          color="#4f46e5"
                        />
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {pasoMatch === 4 && (
                  <View>
                    <Text style={styles.matchQuestion}>
                      Tus Especialistas Recomendados
                    </Text>
                    <Text style={styles.matchSummarySub}>
                      {matchRespuestas.paraQuien} • {matchRespuestas.sintoma}
                    </Text>

                    {matchResultados.length === 0 ? (
                      <Text style={styles.emptySub}>
                        Aún no hay especialistas verificados disponibles.
                      </Text>
                    ) : (
                      matchResultados.map((prof) => (
                        <TouchableOpacity
                          key={prof.id}
                          style={styles.matchResultCard}
                          onPress={() => abrirPerfil(prof.id)}
                        >
                          <View
                            style={[
                              styles.matchResultAvatar,
                              { backgroundColor: prof.color_marca },
                            ]}
                          >
                            <Text style={styles.matchResultLetter}>
                              {prof.nombre_completo.charAt(0).toUpperCase()}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text
                              style={styles.matchResultName}
                              numberOfLines={1}
                            >
                              {prof.nombre_completo}
                            </Text>
                            <Text style={styles.matchResultMeta}>
                              {prof.especialidad} • ${prof.precio_consulta} USD
                            </Text>
                          </View>
                          <Ionicons
                            name="chevron-forward"
                            size={20}
                            color="#4f46e5"
                          />
                        </TouchableOpacity>
                      ))
                    )}

                    <TouchableOpacity
                      style={styles.closeMatchFooterBtn}
                      onPress={() => setModalSmartMatch(false)}
                    >
                      <Text style={styles.closeMatchFooterText}>
                        Explorar todo el directorio
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#0f172a" },
  container: { flex: 1, backgroundColor: "#f8fafc" },
  heroHeader: {
    backgroundColor: "#0f172a",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 22,
  },
  topNavRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  backBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
  countText: { color: "#94a3b8", fontSize: 12, fontWeight: "700" },
  heroTitle: { fontSize: 28, fontWeight: "900", color: "#ffffff" },
  heroSubtitle: {
    fontSize: 13,
    color: "#cbd5e1",
    marginTop: 4,
    marginBottom: 16,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 15,
    fontWeight: "600",
    color: "#0f172a",
  },
  listContainer: { padding: 20, paddingBottom: 60 },
  smartMatchBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#4f46e5",
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
    shadowColor: "#4f46e5",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 5,
  },
  smartMatchTag: {
    fontSize: 10,
    fontWeight: "800",
    color: "#c7d2fe",
    letterSpacing: 1,
    marginBottom: 4,
  },
  smartMatchTitle: { fontSize: 17, fontWeight: "900", color: "#ffffff" },
  smartMatchSub: { fontSize: 12, color: "#e0e7ff", marginTop: 3 },
  smartMatchCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  smartMatchCtaText: { color: "#4f46e5", fontSize: 13, fontWeight: "900" },
  rolTabsRow: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 12,
  },
  rolTabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  rolTabBtnActive: { backgroundColor: "#0f172a" },
  rolTabText: { fontSize: 13, fontWeight: "700", color: "#64748b" },
  rolTabTextActive: { color: "#ffffff" },
  chipsScroll: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  chipActive: { backgroundColor: "#4f46e5", borderColor: "#4f46e5" },
  chipActiveTeal: { backgroundColor: "#0d9488", borderColor: "#0d9488" },
  chipText: { fontSize: 12, fontWeight: "700", color: "#475569" },
  chipTextActive: { color: "#ffffff" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardBanner: {
    height: 76,
    padding: 12,
    alignItems: "flex-end",
  },
  rolBadge: {
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  rolBadgeText: {
    fontSize: 10,
    fontWeight: "900",
    color: "#0f172a",
    textTransform: "uppercase",
  },
  cardBody: { padding: 18, paddingTop: 34 },
  avatarCircle: {
    position: "absolute",
    top: -28,
    left: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#ffffff",
    borderWidth: 3,
    borderColor: "#ffffff",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  avatarLetter: { fontSize: 22, fontWeight: "900" },
  cardName: { fontSize: 18, fontWeight: "900", color: "#0f172a" },
  cardSpecialty: {
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    marginTop: 2,
    marginBottom: 8,
  },
  cardBio: {
    fontSize: 13,
    color: "#64748b",
    lineHeight: 19,
    marginBottom: 14,
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingTop: 12,
  },
  footerRight: { alignItems: "flex-end" },
  footerLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: "#94a3b8",
    letterSpacing: 0.6,
  },
  footerPrice: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
    marginTop: 2,
  },
  footerModality: {
    fontSize: 13,
    fontWeight: "700",
    color: "#334155",
    marginTop: 2,
  },
  emptyBox: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 36,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0f172a",
    marginTop: 12,
  },
  emptySub: {
    fontSize: 13,
    color: "#64748b",
    textAlign: "center",
    marginTop: 6,
    lineHeight: 19,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    maxHeight: "86%",
  },
  progressTrack: {
    height: 5,
    backgroundColor: "#e2e8f0",
    borderRadius: 999,
    overflow: "hidden",
    marginBottom: 16,
  },
  progressFill: { height: "100%", backgroundColor: "#4f46e5" },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalStepLabel: { fontSize: 12, fontWeight: "800", color: "#4f46e5" },
  modalCloseBtn: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
  },
  matchQuestion: {
    fontSize: 22,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 16,
  },
  matchSummarySub: {
    fontSize: 13,
    fontWeight: "600",
    color: "#64748b",
    marginTop: -10,
    marginBottom: 16,
  },
  matchOptionBtn: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
  },
  matchOptionText: { fontSize: 15, fontWeight: "700", color: "#0f172a" },
  matchResultCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 16,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 10,
  },
  matchResultAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  matchResultLetter: { color: "#ffffff", fontSize: 18, fontWeight: "900" },
  matchResultName: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  matchResultMeta: { fontSize: 12, color: "#64748b", marginTop: 2 },
  closeMatchFooterBtn: {
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 6,
  },
  closeMatchFooterText: { fontSize: 14, fontWeight: "700", color: "#64748b" },
});
