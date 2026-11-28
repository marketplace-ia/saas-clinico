import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StatusBar,
  TextInput,
  Modal,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type RolUsuario = "psicologo" | "medico" | "paciente" | "secretaria";
type TabComunidad =
  | "articulos"
  | "profesionales"
  | "talleres"
  | "biblioteca"
  | "convocatorias"
  | "grupos";

interface ArticuloItem {
  id: string;
  titulo: string;
  autor: string;
  categoria: string;
  tiempo_lectura: string;
  fecha_texto: string;
  color: string;
  extracto?: string;
}

interface ProfesionalItem {
  id: string;
  rol: "medico" | "psicologo";
  nombre_completo: string;
  especialidad: string;
  ciudad: string;
  modalidad: string;
  precio_consulta: number;
  color_marca: string;
  bio?: string;
}

interface TallerItem {
  id: string;
  titulo: string;
  descripcion: string;
  fecha?: string | null;
  hora?: string | null;
  modalidad?: string | null;
  precio?: string | null;
  ponente?: string | null;
  color_tematico?: string | null;
  limite?: number | null;
  inscritos?: number | null;
}

interface DocumentoBibliotecaItem {
  id: string;
  titulo: string;
  tipo: string;
  tamano: string;
  acceso: string;
  descripcion: string;
}

interface ConvocatoriaItem {
  id: string;
  tipo: string;
  titulo: string;
  entidad: string;
  ubicacion: string;
  descripcion: string;
  creado_el?: string | null;
}

interface GrupoItem {
  id: string;
  nombre: string;
  descripcion: string;
  categoria?: string | null;
  miembros?: number | null;
  privacidad?: string | null;
  icono?: string | null;
  color_banner?: string | null;
}

type DetalleSeleccionado =
  | { tipo: "articulo"; item: ArticuloItem }
  | { tipo: "profesional"; item: ProfesionalItem }
  | { tipo: "taller"; item: TallerItem }
  | { tipo: "biblioteca"; item: DocumentoBibliotecaItem }
  | { tipo: "convocatoria"; item: ConvocatoriaItem }
  | { tipo: "grupo"; item: GrupoItem };

interface ComunidadScreenProps {
  route?: {
    params?: {
      session?: Session | null;
      userRole?: RolUsuario | null;
    };
  };
  navigation: {
    navigate: (screen: string, params?: Record<string, unknown>) => void;
  };
}

const TABS: { key: TabComunidad; label: string }[] = [
  { key: "articulos", label: "Artículos" },
  { key: "profesionales", label: "Profesionales" },
  { key: "talleres", label: "Talleres" },
  { key: "biblioteca", label: "Biblioteca" },
  { key: "convocatorias", label: "Convocatorias" },
  { key: "grupos", label: "Grupos" },
];

function getRoleAccent(role: RolUsuario): string {
  if (role === "medico") return "#0d9488";
  if (role === "secretaria") return "#0284c7";
  if (role === "paciente") return "#7c3aed";
  return "#4f46e5";
}

function getRoleSoftBg(role: RolUsuario): string {
  if (role === "medico") return "#ccfbf1";
  if (role === "secretaria") return "#e0f2fe";
  if (role === "paciente") return "#ede9fe";
  return "#e0e7ff";
}

function formatearFechaSegura(fecha?: string | null): string {
  if (!fecha) return "Reciente";
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function ComunidadScreen({
  route,
  navigation,
}: ComunidadScreenProps) {
  const sessionParam = route?.params?.session ?? null;
  const userRole: RolUsuario = route?.params?.userRole ?? "psicologo";
  const accentColor = getRoleAccent(userRole);
  const softBgColor = getRoleSoftBg(userRole);

  const isFocused = useIsFocused();
  const [activeTab, setActiveTab] = useState<TabComunidad>("articulos");
  const [busqueda, setBusqueda] = useState("");

  const [articulos, setArticulos] = useState<ArticuloItem[]>([]);
  const [profesionales, setProfesionales] = useState<ProfesionalItem[]>([]);
  const [talleres, setTalleres] = useState<TallerItem[]>([]);
  const [biblioteca, setBiblioteca] = useState<DocumentoBibliotecaItem[]>([]);
  const [convocatorias, setConvocatorias] = useState<ConvocatoriaItem[]>([]);
  const [grupos, setGrupos] = useState<GrupoItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorBD, setErrorBD] = useState<string | null>(null);

  const [detalle, setDetalle] = useState<DetalleSeleccionado | null>(null);
  const [procesandoAccion, setProcesandoAccion] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setErrorBD(null);

      if (activeTab === "articulos") {
        const [resComunidad, resBase] = await Promise.all([
          supabase
            .from("articulos_comunidad")
            .select("*")
            .order("creado_el", { ascending: false }),
          supabase
            .from("articulos")
            .select("*")
            .order("id", { ascending: false }),
        ]);

        const lista: ArticuloItem[] = [];

        if (!resComunidad.error && resComunidad.data) {
          resComunidad.data.forEach((a) => {
            lista.push({
              id: `com_${a.id}`,
              titulo: a.titulo || "Artículo Clínico",
              autor: a.autor || "Equipo Clinesfera",
              categoria: a.categoria || "General",
              tiempo_lectura: a.tiempo_lectura || "5 min",
              fecha_texto: formatearFechaSegura(a.creado_el),
              color: a.imagen_color || accentColor,
            });
          });
        }

        if (!resBase.error && resBase.data) {
          resBase.data.forEach((a) => {
            lista.push({
              id: `art_${a.id}`,
              titulo: a.titulo || "Artículo Clínico",
              autor: a.autor || "Especialista Clinesfera",
              categoria: a.categoria || "Salud Mental",
              tiempo_lectura: a.tiempo_lectura || "5 min",
              fecha_texto: a.fecha || "Reciente",
              color: accentColor,
              extracto: a.extracto || undefined,
            });
          });
        }

        setArticulos(lista);
      } else if (activeTab === "profesionales") {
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

        const combinados: ProfesionalItem[] = [];

        if (!resPsicos.error && resPsicos.data) {
          resPsicos.data.forEach((p) => {
            combinados.push({
              id: p.psicologo_id,
              rol: "psicologo",
              nombre_completo:
                p.nombre_comercial?.trim() ||
                `${p.nombres || ""} ${p.apellidos || ""}`.trim() ||
                "Psicólogo",
              especialidad: p.especialidad || "Salud Mental",
              ciudad: p.ciudad || "No especificada",
              modalidad: p.modalidad || "Ambas",
              precio_consulta: Number(p.precio_consulta) || 0,
              color_marca: p.color_marca || "#4f46e5",
              bio: p.bio || undefined,
            });
          });
        }

        if (!resMedicos.error && resMedicos.data) {
          resMedicos.data.forEach((m) => {
            const nombreBase =
              m.nombre_comercial?.trim() ||
              `${m.nombres || ""} ${m.apellidos || ""}`.trim() ||
              "Médico Especialista";
            const nombreFinal =
              !m.nombre_comercial?.trim() &&
              !nombreBase.toLowerCase().startsWith("dr.") &&
              !nombreBase.toLowerCase().startsWith("dra.")
                ? `Dr. ${nombreBase}`
                : nombreBase;

            combinados.push({
              id: m.medico_id,
              rol: "medico",
              nombre_completo: nombreFinal,
              especialidad: m.especialidad || "Medicina General",
              ciudad: m.ciudad || "No especificada",
              modalidad: m.modalidad || "Ambas",
              precio_consulta: Number(m.precio_consulta) || 0,
              color_marca: m.color_marca || "#0d9488",
              bio: m.bio || undefined,
            });
          });
        }

        combinados.sort((a, b) =>
          a.nombre_completo.localeCompare(b.nombre_completo, "es"),
        );
        setProfesionales(combinados);
      } else if (activeTab === "talleres") {
        const { data, error } = await supabase
          .from("talleres")
          .select("*")
          .order("creado_el", { ascending: false });

        if (error) throw error;
        setTalleres((data as TallerItem[]) || []);
      } else if (activeTab === "biblioteca") {
        const [resBib, resDocs] = await Promise.all([
          supabase.from("documentos_biblioteca").select("*"),
          supabase.from("documentos").select("*"),
        ]);

        const fuente =
          resBib.data && resBib.data.length > 0
            ? resBib.data
            : resDocs.data || [];

        const mapeados: DocumentoBibliotecaItem[] = fuente.map((d) => ({
          id: String(d.id),
          titulo: d.titulo || "Documento Clínico",
          tipo: d.tipo || "PDF",
          tamano: (d as Record<string, string>)["tamaño"] || "—",
          acceso: d.acceso || "Público",
          descripcion: d.descripcion || "",
        }));

        setBiblioteca(mapeados);
      } else if (activeTab === "convocatorias") {
        const { data, error } = await supabase
          .from("convocatorias")
          .select("*")
          .eq("activa", true)
          .order("creado_el", { ascending: false });

        if (error) throw error;
        setConvocatorias((data as ConvocatoriaItem[]) || []);
      } else if (activeTab === "grupos") {
        const { data, error } = await supabase
          .from("comunidad_grupos")
          .select("*")
          .order("miembros", { ascending: false });

        if (error) throw error;
        setGrupos((data as GrupoItem[]) || []);
      }
    } catch (error: unknown) {
      console.error(`Error BD ${activeTab}:`, error);
      setErrorBD(`Error al cargar datos de ${activeTab}.`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeTab, accentColor]);

  useEffect(() => {
    if (isFocused) {
      fetchData();
    }
  }, [isFocused, fetchData]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const abrirPerfilPublico = (profesionalId: string) => {
    setDetalle(null);
    navigation.navigate("PerfilPublico", { profesionalId });
  };

  const postularConvocatoria = async (convocatoria: ConvocatoriaItem) => {
    setProcesandoAccion(true);
    try {
      let currentSession = sessionParam;
      if (!currentSession?.user?.id) {
        const { data } = await supabase.auth.getSession();
        currentSession = data.session;
      }

      if (!currentSession?.user?.id) {
        Alert.alert(
          "Sesión requerida",
          "Inicia sesión para postular a esta convocatoria.",
        );
        return;
      }

      const { error } = await supabase
        .from("convocatorias_postulaciones")
        .insert([
          {
            convocatoria_id: convocatoria.id,
            usuario_id: currentSession.user.id,
            estado: "enviada",
          },
        ]);

      if (error) throw error;

      Alert.alert(
        "Postulación enviada",
        `Tu postulación a "${convocatoria.titulo}" fue registrada correctamente.`,
      );
      setDetalle(null);
    } catch (err: unknown) {
      Alert.alert(
        "No se pudo postular",
        err instanceof Error ? err.message : "Intenta nuevamente.",
      );
    } finally {
      setProcesandoAccion(false);
    }
  };

  const inscribirEnTaller = async (taller: TallerItem) => {
    setProcesandoAccion(true);
    try {
      let currentSession = sessionParam;
      if (!currentSession?.user?.email) {
        const { data } = await supabase.auth.getSession();
        currentSession = data.session;
      }

      if (!currentSession?.user?.email) {
        Alert.alert(
          "Sesión requerida",
          "Inicia sesión para inscribirte en este taller.",
        );
        return;
      }

      const email = currentSession.user.email;
      const nombre =
        (currentSession.user.user_metadata?.nombre as string) ||
        email.split("@")[0];

      const { error } = await supabase.from("taller_inscripciones").insert([
        {
          taller_id: taller.id,
          nombre,
          email,
          estado_pago: "pendiente",
        },
      ]);

      if (error) throw error;

      Alert.alert(
        "Inscripción registrada",
        `Te has inscrito en "${taller.titulo}".`,
      );
      setDetalle(null);
    } catch (err: unknown) {
      Alert.alert(
        "No se pudo inscribir",
        err instanceof Error ? err.message : "Intenta nuevamente.",
      );
    } finally {
      setProcesandoAccion(false);
    }
  };

  // Filtrado por búsqueda según la pestaña activa
  const itemsFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (activeTab === "articulos") {
      if (!q) return articulos;
      return articulos.filter((a) =>
        `${a.titulo} ${a.autor} ${a.categoria}`.toLowerCase().includes(q),
      );
    }
    if (activeTab === "profesionales") {
      if (!q) return profesionales;
      return profesionales.filter((p) =>
        `${p.nombre_completo} ${p.especialidad} ${p.ciudad} ${p.rol}`
          .toLowerCase()
          .includes(q),
      );
    }
    if (activeTab === "talleres") {
      if (!q) return talleres;
      return talleres.filter((t) =>
        `${t.titulo} ${t.ponente || ""} ${t.modalidad || ""}`
          .toLowerCase()
          .includes(q),
      );
    }
    if (activeTab === "biblioteca") {
      if (!q) return biblioteca;
      return biblioteca.filter((d) =>
        `${d.titulo} ${d.tipo} ${d.descripcion}`.toLowerCase().includes(q),
      );
    }
    if (activeTab === "convocatorias") {
      if (!q) return convocatorias;
      return convocatorias.filter((c) =>
        `${c.titulo} ${c.entidad} ${c.ubicacion}`.toLowerCase().includes(q),
      );
    }
    if (!q) return grupos;
    return grupos.filter((g) =>
      `${g.nombre} ${g.descripcion} ${g.categoria || ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [
    activeTab,
    busqueda,
    articulos,
    profesionales,
    talleres,
    biblioteca,
    convocatorias,
    grupos,
  ]);

  // ==========================================
  // RENDERIZADOS POR MÓDULO
  // ==========================================

  const renderArticulo = ({ item }: { item: ArticuloItem }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() => setDetalle({ tipo: "articulo", item })}
    >
      <View
        style={[
          styles.imagePlaceholder,
          { backgroundColor: item.color || accentColor },
        ]}
      >
        <Ionicons
          name="newspaper-outline"
          size={34}
          color="#ffffff"
          style={styles.placeholderIcon}
        />
      </View>
      <View style={styles.cardContent}>
        <View style={styles.cardHeader}>
          <View style={[styles.badge, { backgroundColor: softBgColor }]}>
            <Text style={[styles.badgeText, { color: accentColor }]}>
              {item.categoria}
            </Text>
          </View>
          <Text style={styles.dateText}>{item.fecha_texto}</Text>
        </View>
        <Text style={styles.titleText} numberOfLines={2}>
          {item.titulo}
        </Text>
        {item.extracto ? (
          <Text style={styles.descriptionText} numberOfLines={2}>
            {item.extracto}
          </Text>
        ) : null}
        <View style={styles.cardFooter}>
          <Text style={styles.authorText}>Por {item.autor}</Text>
          <Text style={styles.timeText}>{item.tiempo_lectura}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderProfesional = ({ item }: { item: ProfesionalItem }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() => setDetalle({ tipo: "profesional", item })}
    >
      <View
        style={[
          styles.imagePlaceholder,
          { backgroundColor: item.color_marca, height: 96 },
        ]}
      >
        <View style={styles.rolPillOverlay}>
          <Text style={styles.rolPillText}>
            {item.rol === "medico" ? "Médico" : "Psicólogo"}
          </Text>
        </View>
      </View>
      <View style={styles.cardContent}>
        <View style={styles.avatarAbsolute}>
          <Text
            style={[styles.avatarAbsoluteText, { color: item.color_marca }]}
          >
            {item.nombre_completo.charAt(0).toUpperCase()}
          </Text>
        </View>
        <Text style={[styles.titleText, { marginTop: 22 }]} numberOfLines={1}>
          {item.nombre_completo}
        </Text>
        <Text style={[styles.specialtyText, { color: item.color_marca }]}>
          {item.especialidad}
        </Text>
        {item.bio ? (
          <Text style={styles.descriptionText} numberOfLines={2}>
            {item.bio}
          </Text>
        ) : null}
        <View style={styles.cardFooter}>
          <View style={styles.infoRow}>
            <Ionicons name="location-outline" size={14} color="#64748b" />
            <Text style={styles.infoText}>{item.ciudad}</Text>
          </View>
          <Text style={styles.priceText}>
            {item.precio_consulta > 0
              ? `$${item.precio_consulta} USD`
              : item.modalidad}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderTaller = ({ item }: { item: TallerItem }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() => setDetalle({ tipo: "taller", item })}
    >
      <View
        style={[
          styles.imagePlaceholder,
          { backgroundColor: item.color_tematico || accentColor, height: 84 },
        ]}
      >
        <Ionicons
          name="school-outline"
          size={30}
          color="#ffffff"
          style={styles.placeholderIcon}
        />
      </View>
      <View style={styles.cardContent}>
        <View style={styles.cardHeader}>
          <View style={[styles.badge, { backgroundColor: softBgColor }]}>
            <Text style={[styles.badgeText, { color: accentColor }]}>
              {item.modalidad || "Online"}
            </Text>
          </View>
          <Text style={styles.dateText}>
            {item.fecha || "Próximamente"}
            {item.hora ? ` • ${item.hora}` : ""}
          </Text>
        </View>
        <Text style={styles.titleText} numberOfLines={2}>
          {item.titulo}
        </Text>
        <Text style={styles.descriptionText} numberOfLines={2}>
          {item.descripcion}
        </Text>
        <View style={styles.cardFooter}>
          <Text style={styles.authorText}>
            {item.ponente || "Especialista Clinesfera"}
          </Text>
          <Text style={[styles.priceText, { color: accentColor }]}>
            {item.precio || "Gratuito"}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderDocumentoBiblioteca = ({
    item,
  }: {
    item: DocumentoBibliotecaItem;
  }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() => setDetalle({ tipo: "biblioteca", item })}
    >
      <View style={styles.cardContent}>
        <View style={styles.cardHeader}>
          <View style={[styles.badge, { backgroundColor: softBgColor }]}>
            <Text style={[styles.badgeText, { color: accentColor }]}>
              {item.tipo}
            </Text>
          </View>
          <Text style={styles.dateText}>{item.tamano}</Text>
        </View>
        <Text style={styles.titleText}>{item.titulo}</Text>
        <Text style={styles.descriptionText} numberOfLines={3}>
          {item.descripcion}
        </Text>
        <View style={styles.cardFooter}>
          <Text style={styles.infoText}>Acceso: {item.acceso}</Text>
          <Text style={[styles.timeText, { color: accentColor }]}>
            Ver ficha →
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderConvocatoria = ({ item }: { item: ConvocatoriaItem }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() => setDetalle({ tipo: "convocatoria", item })}
    >
      <View style={styles.cardContent}>
        <View style={styles.cardHeader}>
          <View style={[styles.badge, { backgroundColor: softBgColor }]}>
            <Text style={[styles.badgeText, { color: accentColor }]}>
              {item.tipo || "General"}
            </Text>
          </View>
          <Text style={styles.dateText}>
            {formatearFechaSegura(item.creado_el)}
          </Text>
        </View>
        <Text style={styles.titleText}>{item.titulo}</Text>
        <Text style={styles.authorText} numberOfLines={1}>
          {item.entidad}
        </Text>
        <Text style={styles.descriptionText} numberOfLines={2}>
          {item.descripcion}
        </Text>
        <View style={styles.cardFooter}>
          <View style={styles.infoRow}>
            <Ionicons name="location-outline" size={14} color="#64748b" />
            <Text style={styles.infoText}>{item.ubicacion || "Remoto"}</Text>
          </View>
          <Text style={[styles.timeText, { color: accentColor }]}>
            Postular →
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderGrupo = ({ item }: { item: GrupoItem }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() => setDetalle({ tipo: "grupo", item })}
    >
      <View
        style={[
          styles.imagePlaceholder,
          { backgroundColor: item.color_banner || "#8b5cf6", height: 76 },
        ]}
      />
      <View style={styles.cardContent}>
        <View style={styles.avatarAbsoluteSm}>
          <Text style={styles.avatarAbsoluteTextSm}>{item.icono || "👥"}</Text>
        </View>
        <Text style={[styles.titleText, { marginTop: 12 }]}>{item.nombre}</Text>
        <Text style={styles.descriptionText} numberOfLines={2}>
          {item.descripcion}
        </Text>
        <View style={styles.cardFooter}>
          <Text style={styles.infoText}>{item.privacidad || "Público"}</Text>
          <Text style={styles.timeText}>{item.miembros ?? 0} Miembros</Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderItem = ({ item }: { item: unknown }) => {
    if (activeTab === "articulos")
      return renderArticulo({ item: item as ArticuloItem });
    if (activeTab === "profesionales")
      return renderProfesional({ item: item as ProfesionalItem });
    if (activeTab === "talleres")
      return renderTaller({ item: item as TallerItem });
    if (activeTab === "biblioteca")
      return renderDocumentoBiblioteca({
        item: item as DocumentoBibliotecaItem,
      });
    if (activeTab === "convocatorias")
      return renderConvocatoria({ item: item as ConvocatoriaItem });
    return renderGrupo({ item: item as GrupoItem });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Comunidad</Text>
          <Text style={styles.headerSubtitle}>
            Descubre especialistas, artículos y formación clínica
          </Text>

          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color="#94a3b8" />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar en esta sección..."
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

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabScrollContainer}
          >
            {TABS.map((tab) => {
              const activo = activeTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[
                    styles.tabButton,
                    activo && { borderBottomColor: accentColor },
                  ]}
                  onPress={() => {
                    setActiveTab(tab.key);
                    setBusqueda("");
                  }}
                >
                  <Text
                    style={[
                      styles.tabText,
                      activo && { color: accentColor, fontWeight: "800" },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {errorBD && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorBD}</Text>
          </View>
        )}

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={accentColor} />
          </View>
        ) : itemsFiltrados.length === 0 && !errorBD ? (
          <View style={styles.centerBox}>
            <Ionicons name="folder-open-outline" size={60} color="#cbd5e1" />
            <Text style={styles.emptyText}>
              No se encontraron elementos en esta sección.
            </Text>
          </View>
        ) : (
          <FlatList
            data={itemsFiltrados as { id: string }[]}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContainer}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              activeTab === "profesionales" ? (
                <TouchableOpacity
                  style={[
                    styles.directoryShortcutBtn,
                    { backgroundColor: accentColor },
                  ]}
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate("Directorio")}
                >
                  <Ionicons name="sparkles" size={18} color="#ffffff" />
                  <Text style={styles.directoryShortcutText}>
                    Abrir Directorio Completo + SmartMatch
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color="#ffffff" />
                </TouchableOpacity>
              ) : undefined
            }
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={accentColor}
              />
            }
          />
        )}

        {/* MODAL DE DETALLE INTERACTIVO */}
        <Modal
          visible={!!detalle}
          animationType="slide"
          transparent
          onRequestClose={() => setDetalle(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalHeaderTitle}>
                  {detalle?.tipo === "articulo" && "Artículo Clínico"}
                  {detalle?.tipo === "profesional" && "Perfil Profesional"}
                  {detalle?.tipo === "taller" && "Detalle del Taller"}
                  {detalle?.tipo === "biblioteca" && "Biblioteca Clínica"}
                  {detalle?.tipo === "convocatoria" && "Convocatoria"}
                  {detalle?.tipo === "grupo" && "Grupo de Comunidad"}
                </Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setDetalle(null)}
                >
                  <Ionicons name="close" size={22} color="#64748b" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                {detalle?.tipo === "articulo" && (
                  <View>
                    <View
                      style={[
                        styles.badge,
                        {
                          backgroundColor: softBgColor,
                          alignSelf: "flex-start",
                        },
                      ]}
                    >
                      <Text style={[styles.badgeText, { color: accentColor }]}>
                        {detalle.item.categoria}
                      </Text>
                    </View>
                    <Text style={styles.modalMainTitle}>
                      {detalle.item.titulo}
                    </Text>
                    <Text style={styles.modalMeta}>
                      Por {detalle.item.autor} • {detalle.item.fecha_texto} •{" "}
                      {detalle.item.tiempo_lectura}
                    </Text>
                    <Text style={styles.modalBody}>
                      {detalle.item.extracto ||
                        "Contenido clínico publicado en la red de Clinesfera."}
                    </Text>
                  </View>
                )}

                {detalle?.tipo === "profesional" && (
                  <View>
                    <View
                      style={[
                        styles.badge,
                        {
                          backgroundColor:
                            detalle.item.rol === "medico"
                              ? "#ccfbf1"
                              : "#e0e7ff",
                          alignSelf: "flex-start",
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.badgeText,
                          { color: detalle.item.color_marca },
                        ]}
                      >
                        {detalle.item.rol === "medico"
                          ? "Médico Verificado"
                          : "Psicólogo Verificado"}
                      </Text>
                    </View>
                    <Text style={styles.modalMainTitle}>
                      {detalle.item.nombre_completo}
                    </Text>
                    <Text style={styles.modalMeta}>
                      {detalle.item.especialidad} • {detalle.item.ciudad} •{" "}
                      {detalle.item.modalidad}
                    </Text>
                    <Text style={styles.modalBody}>
                      {detalle.item.bio ||
                        "Especialista verificado disponible para consultas en Clinesfera."}
                    </Text>
                    {detalle.item.precio_consulta > 0 && (
                      <Text style={styles.modalPrice}>
                        Consulta: ${detalle.item.precio_consulta} USD
                      </Text>
                    )}
                    <TouchableOpacity
                      style={[
                        styles.modalActionBtn,
                        { backgroundColor: detalle.item.color_marca },
                      ]}
                      onPress={() => abrirPerfilPublico(detalle.item.id)}
                    >
                      <Text style={styles.modalActionText}>
                        Ver Perfil Público y Agendar →
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {detalle?.tipo === "taller" && (
                  <View>
                    <Text style={styles.modalMainTitle}>
                      {detalle.item.titulo}
                    </Text>
                    <Text style={styles.modalMeta}>
                      {detalle.item.ponente || "Clinesfera"} •{" "}
                      {detalle.item.fecha || "Fecha por definir"}{" "}
                      {detalle.item.hora ? `• ${detalle.item.hora}` : ""}
                    </Text>
                    <Text style={styles.modalBody}>
                      {detalle.item.descripcion}
                    </Text>
                    <Text style={styles.modalPrice}>
                      Inversión: {detalle.item.precio || "Gratuito"}
                    </Text>
                    <TouchableOpacity
                      style={[
                        styles.modalActionBtn,
                        { backgroundColor: accentColor },
                      ]}
                      disabled={procesandoAccion}
                      onPress={() => inscribirEnTaller(detalle.item)}
                    >
                      {procesandoAccion ? (
                        <ActivityIndicator color="#ffffff" />
                      ) : (
                        <Text style={styles.modalActionText}>
                          Inscribirme al Taller
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                )}

                {detalle?.tipo === "biblioteca" && (
                  <View>
                    <Text style={styles.modalMainTitle}>
                      {detalle.item.titulo}
                    </Text>
                    <Text style={styles.modalMeta}>
                      {detalle.item.tipo} • {detalle.item.tamano} • Acceso:{" "}
                      {detalle.item.acceso}
                    </Text>
                    <Text style={styles.modalBody}>
                      {detalle.item.descripcion ||
                        "Recurso de apoyo clínico disponible en la biblioteca."}
                    </Text>
                  </View>
                )}

                {detalle?.tipo === "convocatoria" && (
                  <View>
                    <Text style={styles.modalMainTitle}>
                      {detalle.item.titulo}
                    </Text>
                    <Text style={styles.modalMeta}>
                      {detalle.item.entidad} • {detalle.item.ubicacion}
                    </Text>
                    <Text style={styles.modalBody}>
                      {detalle.item.descripcion}
                    </Text>
                    <TouchableOpacity
                      style={[
                        styles.modalActionBtn,
                        { backgroundColor: accentColor },
                      ]}
                      disabled={procesandoAccion}
                      onPress={() => postularConvocatoria(detalle.item)}
                    >
                      {procesandoAccion ? (
                        <ActivityIndicator color="#ffffff" />
                      ) : (
                        <Text style={styles.modalActionText}>
                          Enviar Postulación
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                )}

                {detalle?.tipo === "grupo" && (
                  <View>
                    <Text style={styles.modalMainTitle}>
                      {detalle.item.icono || "👥"} {detalle.item.nombre}
                    </Text>
                    <Text style={styles.modalMeta}>
                      {detalle.item.privacidad || "Público"} •{" "}
                      {detalle.item.miembros ?? 0} Miembros
                    </Text>
                    <Text style={styles.modalBody}>
                      {detalle.item.descripcion}
                    </Text>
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
  safeArea: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  container: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    backgroundColor: "#ffffff",
    paddingTop: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  headerTitle: { fontSize: 28, fontWeight: "900", color: "#0f172a" },
  headerSubtitle: {
    fontSize: 13,
    color: "#64748b",
    marginTop: 3,
    marginBottom: 14,
    fontWeight: "500",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 8,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: "#0f172a" },
  tabScrollContainer: { paddingBottom: 0, gap: 18 },
  tabButton: {
    paddingVertical: 11,
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
  },
  tabText: { fontSize: 14, fontWeight: "600", color: "#64748b" },
  listContainer: { padding: 20, paddingBottom: 110 },
  directoryShortcutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    marginBottom: 16,
    gap: 8,
  },
  directoryShortcutText: {
    flex: 1,
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800",
  },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  emptyText: {
    marginTop: 14,
    fontSize: 15,
    color: "#94a3b8",
    fontWeight: "600",
    textAlign: "center",
  },
  errorBox: {
    margin: 20,
    padding: 15,
    backgroundColor: "#fef2f2",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#fecaca",
  },
  errorText: { color: "#ef4444", fontWeight: "700" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    marginBottom: 18,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 3,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  imagePlaceholder: {
    height: 112,
    justifyContent: "center",
    alignItems: "center",
  },
  placeholderIcon: { opacity: 0.65 },
  rolPillOverlay: {
    position: "absolute",
    top: 12,
    right: 12,
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  rolPillText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0f172a",
    textTransform: "uppercase",
  },
  cardContent: { padding: 18 },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  badge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  dateText: { fontSize: 12, color: "#94a3b8", fontWeight: "600" },
  titleText: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0f172a",
    lineHeight: 23,
    marginBottom: 6,
  },
  specialtyText: {
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    marginBottom: 10,
  },
  descriptionText: {
    fontSize: 14,
    color: "#64748b",
    marginBottom: 12,
    lineHeight: 20,
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingTop: 12,
  },
  authorText: { fontSize: 13, fontWeight: "700", color: "#475569", flex: 1 },
  timeText: { fontSize: 12, fontWeight: "700", color: "#64748b" },
  priceText: { fontSize: 13, fontWeight: "800", color: "#0f172a" },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  infoText: { fontSize: 13, fontWeight: "600", color: "#64748b" },
  avatarAbsolute: {
    position: "absolute",
    top: -30,
    left: 18,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#f8fafc",
    borderWidth: 4,
    borderColor: "#ffffff",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 10,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  avatarAbsoluteText: { fontSize: 22, fontWeight: "900" },
  avatarAbsoluteSm: {
    position: "absolute",
    top: -20,
    left: 18,
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#ffffff",
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 10,
  },
  avatarAbsoluteTextSm: { fontSize: 20 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    maxHeight: "82%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalHeaderTitle: { fontSize: 14, fontWeight: "800", color: "#64748b" },
  modalCloseBtn: {
    padding: 6,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
  },
  modalMainTitle: {
    fontSize: 21,
    fontWeight: "900",
    color: "#0f172a",
    marginTop: 8,
    marginBottom: 6,
  },
  modalMeta: {
    fontSize: 13,
    fontWeight: "600",
    color: "#64748b",
    marginBottom: 14,
  },
  modalBody: {
    fontSize: 15,
    color: "#334155",
    lineHeight: 23,
    marginBottom: 18,
  },
  modalPrice: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 16,
  },
  modalActionBtn: {
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
    marginBottom: 12,
  },
  modalActionText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
});
