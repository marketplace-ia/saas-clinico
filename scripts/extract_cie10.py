import csv
import re
import sys
from pathlib import Path
import fitz  # PyMuPDF

# ------------------------------------------------------------------
# CONFIGURACIÓN
# ------------------------------------------------------------------
PDF_PATH = Path(r"C:\Users\ESTEBAN\Desktop\volume1.pdf")
CSV_OUT = Path(r"C:\Users\ESTEBAN\Desktop\catalogo_cie10.csv")

CAPITULOS = [
    ("A00", "B99", "Cap. I - Ciertas enfermedades infecciosas y parasitarias"),
    ("C00", "D48", "Cap. II - Tumores [neoplasias]"),
    ("D50", "D89", "Cap. III - Enfermedades de la sangre y órganos hematopoyéticos"),
    ("E00", "E90", "Cap. IV - Enfermedades endocrinas, nutricionales y metabólicas"),
    ("F00", "F99", "Cap. V - Trastornos mentales y del comportamiento"),
    ("G00", "G99", "Cap. VI - Enfermedades del sistema nervioso"),
    ("H00", "H59", "Cap. VII - Enfermedades del ojo y sus anexos"),
    ("H60", "H95", "Cap. VIII - Enfermedades del oído y de la apófisis mastoides"),
    ("I00", "I99", "Cap. IX - Enfermedades del sistema circulatorio"),
    ("J00", "J99", "Cap. X - Enfermedades del sistema respiratorio"),
    ("K00", "K93", "Cap. XI - Enfermedades del sistema digestivo"),
    ("L00", "L99", "Cap. XII - Enfermedades de la piel y del tejido subcutáneo"),
    ("M00", "M99", "Cap. XIII - Enfermedades del sistema osteomuscular y tejido conjuntivo"),
    ("N00", "N99", "Cap. XIV - Enfermedades del sistema genitourinario"),
    ("O00", "O99", "Cap. XV - Embarazo, parto y puerperio"),
    ("P00", "P96", "Cap. XVI - Ciertas afecciones originadas en el período perinatal"),
    ("Q00", "Q99", "Cap. XVII - Malformaciones congénitas y anomalías cromosómicas"),
    ("R00", "R99", "Cap. XVIII - Síntomas, signos y hallazgos anormales clínicos"),
    ("S00", "T98", "Cap. XIX - Traumatismos, envenenamientos y causas externas"),
    ("V01", "Y98", "Cap. XX - Causas externas de morbilidad y de mortalidad"),
    ("Z00", "Z99", "Cap. XXI - Factores que influyen en el estado de salud"),
    ("U00", "U99", "Cap. XXII - Códigos para propósitos especiales"),
]

# Códigos de alta intersección entre Medicina General y Psicología
PREFIJOS_AMBAS = (
    "F00", "F01", "F02", "F03", "F05", "F06",
    "F10", "F11", "F12", "F17", "F19",
    "F32", "F33", "F41", "F43", "F45", "F51",
    "G44.2", "G47", "R45", "R46", "T74",
    "Z55", "Z56", "Z59", "Z60", "Z61", "Z62", "Z63", "Z64", "Z65",
    "Z71", "Z72", "Z73", "Z81", "Z86.4", "Z86.5", "Z91",
)

RE_CODE_FULL = re.compile(r"^([A-Z]\d{2}(?:\.\d)?)(?:\s*[†*])?\s+(?![–-])(.+)$")
RE_SUBCODE_SHORT = re.compile(r"^\.(\d)(?:\s*[†*])?\s+(.+)$")
RE_BLOCK_HEADER = re.compile(r"\([A-Z]\d{2}[–-][A-Z]\d{2}\)\s*$")
RE_CHAPTER_HEADER = re.compile(r"^Cap[íi]tulo\s+[IVXLCDM]+\b", re.IGNORECASE)
RE_ONLY_NUMBER = re.compile(r"^\d{1,4}$")
RE_NOTE_START = re.compile(
    r"^(Incluye|Excluye|Nota|Notas|Use c[óo]digo|Las siguientes|Subdivisiones|Ver tambi[ée]n|Codifique)\b",
    re.IGNORECASE,
)
RE_STOP_SECTIONS = re.compile(
    r"^(Morfolog[íi]a de los tumores|Listas especiales de tabulaci[óo]n|Reglamento de nomenclatura)\b",
    re.IGNORECASE,
)
RE_RUNNING_HEADER = re.compile(
    r"^(CLASIFICACI[ÓO]N INTERNACIONAL|LISTA TABULAR|LISTA DE CATEGOR[ÍI]AS|CIE-10)\b",
    re.IGNORECASE,
)


def obtener_capitulo(codigo: str) -> str:
    base = codigo[:3]
    for ini, fin, nombre in CAPITULOS:
        if ini <= base <= fin:
            return nombre
    return "Otros códigos CIE-10"


def obtener_area(codigo: str) -> str:
    if any(
        codigo == p
        or codigo.startswith(p + ".")
        or (len(p) == 3 and codigo.startswith(p))
        for p in PREFIJOS_AMBAS
    ):
        return "ambas"
    if codigo.startswith("F"):
        return "psicologia"
    if "X60" <= codigo[:3] <= "X84":
        return "ambas"
    return "medicina"


def limpiar_espacios(texto: str) -> str:
    texto = re.sub(r"\s+", " ", texto).strip()
    texto = re.sub(r"\s+([,.;:])", r"\1", texto)
    return texto


def es_span_negrita(span: dict) -> bool:
    font = (span.get("font") or "").lower()
    flags = int(span.get("flags") or 0)
    return bool(flags & 16) or ("bold" in font) or ("black" in font)


def extraer_lineas_visuales(page: fitz.Page) -> list[dict]:
    """Reconstruye cada renglón visual con texto y bandera de negrita."""
    page_h = page.rect.height
    data = page.get_text("dict")
    spans_validos = []

    for block in data.get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            for span in line.get("spans", []):
                txt = span.get("text") or ""
                if not txt.strip():
                    continue
                x0, y0, x1, y1 = span["bbox"]
                # Descartar encabezados y pies de página
                if y0 < 40 or y1 > page_h - 38:
                    continue
                spans_validos.append(
                    {
                        "text": txt,
                        "x0": x0,
                        "y0": y0,
                        "x1": x1,
                        "bold": es_span_negrita(span),
                        "size": float(span.get("size") or 0),
                    }
                )

    spans_validos.sort(key=lambda s: (round(s["y0"], 1), s["x0"]))

    filas: list[list[dict]] = []
    for sp in spans_validos:
        if not filas or abs(sp["y0"] - filas[-1][0]["y0"]) > 3.5:
            filas.append([sp])
        else:
            filas[-1].append(sp)

    resultado = []
    for fila in filas:
        fila.sort(key=lambda s: s["x0"])
        partes = []
        prev_x1 = None
        bold_chars = 0
        total_chars = 0

        for idx_sp, sp in enumerate(fila):
            t = sp["text"]
            if prev_x1 is not None:
                gap = sp["x0"] - prev_x1
                if gap > 1.5 and partes and not partes[-1].endswith(" ") and not t.startswith(" "):
                    partes.append(" ")
            partes.append(t)
            prev_x1 = sp["x1"]

            # Calcular si la parte descriptiva (no el primer span si es solo código) es bold
            t_strip = t.strip()
            if idx_sp > 0 or not re.match(r"^[A-Z]\d{2}(?:\.\d)?[†*]?$", t_strip):
                n = len(t_strip)
                total_chars += n
                if sp["bold"]:
                    bold_chars += n

        texto_fila = limpiar_espacios("".join(partes))
        if not texto_fila:
            continue

        desc_bold = (bold_chars / total_chars) >= 0.6 if total_chars > 0 else fila[0]["bold"]
        resultado.append(
            {
                "text": texto_fila,
                "x0": fila[0]["x0"],
                "bold": desc_bold,
                "first_bold": fila[0]["bold"],
            }
        )

    return resultado


def extraer_cie10(pdf_path: Path) -> dict[str, dict]:
    doc = fitz.open(str(pdf_path))
    total_paginas = len(doc)
    print(f"Leyendo {total_paginas} páginas de: {pdf_path.name}")

    registros: dict[str, dict] = {}
    actual: dict | None = None
    cat3_actual: str | None = None
    en_nota = False
    visto_cap_z = False
    detener = False

    def commit_actual():
        nonlocal actual
        if not actual:
            return
        cod = actual["codigo"]
        desc = limpiar_espacios(actual["descripcion"])
        es_bold = actual["bold"]

        # Quitar posibles dos puntos o guiones colgantes
        desc = desc.rstrip(" -–—")
        if not desc:
            actual = None
            return

        # Si el código ya existe:
        # - Para 3 caracteres: preferir la versión en negrita (Lista Tabular) si la actual es bold,
        #   o conservar la que no tenga texto sobrante.
        # - Para 4 caracteres: guardar la primera aparición válida en Lista Tabular.
        prev = registros.get(cod)
        if prev is None:
            registros[cod] = {
                "codigo": cod,
                "descripcion": desc,
                "capitulo": obtener_capitulo(cod),
                "area": obtener_area(cod),
                "activo": "true",
                "_bold": es_bold,
            }
        elif es_bold and not prev.get("_bold"):
            registros[cod]["descripcion"] = desc
            registros[cod]["_bold"] = True

        actual = None

    for idx, page in enumerate(doc, start=1):
        if detener:
            break

        if idx % 150 == 0 or idx == total_paginas:
            print(f"  Procesando página {idx}/{total_paginas} ({len(registros)} códigos acumulados)...")

        for item in extraer_lineas_visuales(page):
            linea = item["text"]
            es_bold = item["bold"]
            first_bold = item["first_bold"]

            # Detenerse solo al llegar a anexos reales después de haber leído el capítulo Z
            if visto_cap_z and RE_STOP_SECTIONS.match(linea):
                commit_actual()
                print(f"  Fin de Lista Tabular detectado en página {idx}: '{linea}'")
                detener = True
                break

            if RE_ONLY_NUMBER.match(linea) or RE_RUNNING_HEADER.match(linea):
                continue

            if RE_CHAPTER_HEADER.match(linea) or RE_BLOCK_HEADER.search(linea):
                commit_actual()
                en_nota = False
                continue

            if len(linea) > 18 and linea.isupper() and not RE_CODE_FULL.match(linea):
                commit_actual()
                continue

            if RE_NOTE_START.match(linea):
                commit_actual()
                en_nota = True
                continue

            # 1) Código completo (A00 o A00.0)
            m_full = RE_CODE_FULL.match(linea)
            if m_full:
                cod = m_full.group(1).upper()
                desc = limpiar_espacios(m_full.group(2))

                # Evitar falsos positivos de referencias cruzadas en texto normal
                if "." in cod and not first_bold:
                    continue

                commit_actual()

                if "." in cod:
                    if cod.startswith("Z"):
                        visto_cap_z = True
                    cat3_actual = cod[:3]
                else:
                    cat3_actual = cod

                en_nota = False
                actual = {
                    "codigo": cod,
                    "descripcion": desc,
                    "bold": es_bold,
                    "x0": item["x0"],
                }
                continue

            # 2) Subcódigo abreviado (.0, .1, ...)
            m_sub = RE_SUBCODE_SHORT.match(linea)
            if m_sub and cat3_actual and first_bold:
                commit_actual()
                cod = f"{cat3_actual}.{m_sub.group(1)}"
                desc = limpiar_espacios(m_sub.group(2))
                if cod.startswith("Z"):
                    visto_cap_z = True
                en_nota = False
                actual = {
                    "codigo": cod,
                    "descripcion": desc,
                    "bold": es_bold,
                    "x0": item["x0"],
                }
                continue

            # 3) Continuación del título del código actual
            if actual and not en_nota:
                # Si el título empezó en negrita (Lista Tabular), solo continuamos con negrita.
                # Esto corta limpiamente los sinónimos (J00) y los párrafos del Cap. V (F32.1, F41.1).
                if actual["bold"] and not es_bold:
                    commit_actual()
                    continue

                if linea.startswith(("•", "-", "–", "—", "·")) or linea.endswith(":"):
                    commit_actual()
                    en_nota = True
                    continue

                prev_desc = actual["descripcion"]
                if prev_desc.endswith("-") and not prev_desc.endswith(" -"):
                    combinado = prev_desc[:-1] + linea
                else:
                    combinado = f"{prev_desc} {linea}"

                if len(combinado) <= 220:
                    actual["descripcion"] = limpiar_espacios(combinado)
                else:
                    commit_actual()

    commit_actual()
    doc.close()
    return registros


def main():
    pdf_path = Path(sys.argv[1]) if len(sys.argv) > 1 else PDF_PATH
    if not pdf_path.exists():
        print(f"ERROR: No se encontró el PDF en: {pdf_path}")
        sys.exit(1)

    registros = extraer_cie10(pdf_path)
    ordenados = sorted(registros.values(), key=lambda r: r["codigo"])

    CSV_OUT.parent.mkdir(parents=True, exist_ok=True)
    with open(CSV_OUT, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f, fieldnames=["codigo", "descripcion", "capitulo", "area", "activo"]
        )
        writer.writeheader()
        for r in ordenados:
            writer.writerow(
                {
                    "codigo": r["codigo"],
                    "descripcion": r["descripcion"],
                    "capitulo": r["capitulo"],
                    "area": r["area"],
                    "activo": r["activo"],
                }
            )

    c3 = sum(1 for r in ordenados if "." not in r["codigo"])
    c4 = sum(1 for r in ordenados if "." in r["codigo"])
    por_area = {}
    for r in ordenados:
        por_area[r["area"]] = por_area.get(r["area"], 0) + 1
    max_len = max((len(r["descripcion"]) for r in ordenados), default=0)

    print("\n=== RESUMEN DE EXTRACCIÓN ===")
    print(f"Total códigos únicos: {len(ordenados)} (3 caracteres: {c3} | 4 caracteres: {c4})")
    print(f"Distribución por área: {por_area}")
    print(f"Longitud máxima de descripción: {max_len} caracteres")
    print(f"Archivo generado: {CSV_OUT}")

    print("\n=== MUESTRA DE VERIFICACIÓN ===")
    for cod in ["A00", "A05", "A17", "B20", "F32.1", "F41.1", "J00", "V01", "Z00.0", "Z73.0"]:
        if cod in registros:
            r = registros[cod]
            print(f"  {r['codigo']:6} | {r['area']:10} | {r['descripcion']}")
        else:
            print(f"  {cod:6} | (no encontrado)")


if __name__ == "__main__":
    main()