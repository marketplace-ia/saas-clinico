import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { encryptSecret, validateP12Certificate } from "@/lib/billing/sriCrypto";

const CORREOS_DEMO = new Set([
  "demo@clinesfera.com",
  "demo-medico@clinesfera.com",
]);

const REGIMENES_VALIDOS = new Set([
  "GENERAL",
  "RIMPE_EMPRENDEDOR",
  "RIMPE_NEGOCIO_POPULAR",
]);

const AMBIENTES_VALIDOS = new Set(["testing", "production"]);

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function obtenerUsuarioAutenticado(request: NextRequest) {
  const authHeader = request.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.replace("Bearer ", "").trim();
    const {
      data: { user },
      error,
    } = await supabaseAdmin.auth.getUser(token);
    if (!error && user) return user;
  }

  const supabaseCookie = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll() {},
      },
    },
  );

  const {
    data: { user },
  } = await supabaseCookie.auth.getUser();
  return user;
}

export async function POST(request: NextRequest) {
  try {
    const user = await obtenerUsuarioAutenticado(request);
    if (!user || !user.email) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    if (CORREOS_DEMO.has(user.email.toLowerCase())) {
      return NextResponse.json(
        {
          error:
            "Cuenta de Tour Interactivo en modo solo lectura. Crea tu cuenta profesional para configurar tu facturación SRI.",
        },
        { status: 403 },
      );
    }

    const formData = await request.formData();
    const rolSolicitado = String(formData.get("rol") || "").toLowerCase();
    const tributarioStr = formData.get("tributario") as string | null;
    const configuracionStr = formData.get("configuracion") as string | null;
    const firmaEntry = formData.get("firma");
    const firmaFile = firmaEntry instanceof File ? firmaEntry : null;
    const passwordFirma = (formData.get("passwordFirma") as string | null) ?? "";

    if (!tributarioStr || !configuracionStr) {
      return NextResponse.json(
        { error: "Faltan datos requeridos (identidad tributaria o configuración)." },
        { status: 400 },
      );
    }

    const { data: rolDb } = await supabaseAdmin
      .from("roles_usuarios")
      .select("rol")
      .eq("correo", user.email)
      .maybeSingle();

    const rolEfectivo =
      rolDb?.rol === "medico" || rolDb?.rol === "psicologo"
        ? rolDb.rol
        : rolSolicitado === "medico"
          ? "medico"
          : "psicologo";

    const esMedico = rolEfectivo === "medico";
    const tablaTributario = esMedico
      ? "perfil_tributario_medico"
      : "perfil_tributario_psicologo";
    const tablaConfig = esMedico
      ? "configuracion_facturacion_medico"
      : "configuracion_facturacion_psicologo";
    const colTitular = esMedico ? "medico_id" : "psicologo_id";

    const tributario = JSON.parse(tributarioStr) as {
      ruc?: string;
      razon_social?: string;
      nombre_comercial?: string;
      direccion_matriz?: string;
      obligado_contabilidad?: boolean;
      regimen_tributario?: string;
    };

    const configuracion = JSON.parse(configuracionStr) as {
      establecimiento?: string;
      punto_emision?: string;
      ambiente?: string;
      secuencial_actual?: number | string;
    };

    const ruc = String(tributario.ruc || "").replace(/\D/g, "");
    if (!/^(0[1-9]|1[0-9]|2[0-4]|30)\d{8}(?!000)\d{3}$/.test(ruc)) {
      return NextResponse.json(
        {
          error:
            "El RUC debe tener 13 dígitos numéricos válidos según el formato del SRI de Ecuador.",
        },
        { status: 400 },
      );
    }

    const razonSocial = String(tributario.razon_social || "")
      .trim()
      .toUpperCase();
    const nombreComercial = String(tributario.nombre_comercial || "")
      .trim()
      .toUpperCase();
    const direccionMatriz = String(tributario.direccion_matriz || "")
      .trim()
      .toUpperCase();

    if (!razonSocial || !direccionMatriz) {
      return NextResponse.json(
        { error: "La Razón Social y la Dirección Matriz son obligatorias." },
        { status: 400 },
      );
    }

    const establecimiento = String(configuracion.establecimiento || "").trim();
    const puntoEmision = String(configuracion.punto_emision || "").trim();
    if (!/^\d{3}$/.test(establecimiento) || establecimiento === "000") {
      return NextResponse.json(
        { error: "El Establecimiento debe tener 3 dígitos (ej. 001)." },
        { status: 400 },
      );
    }
    if (!/^\d{3}$/.test(puntoEmision) || puntoEmision === "000") {
      return NextResponse.json(
        { error: "El Punto de Emisión debe tener 3 dígitos (ej. 001)." },
        { status: 400 },
      );
    }

    const ambiente = AMBIENTES_VALIDOS.has(String(configuracion.ambiente))
      ? String(configuracion.ambiente)
      : "testing";

    const regimenTributario = REGIMENES_VALIDOS.has(
      String(tributario.regimen_tributario),
    )
      ? String(tributario.regimen_tributario)
      : "GENERAL";

    const secuencialNum = Number(configuracion.secuencial_actual ?? 0);
    if (!Number.isInteger(secuencialNum) || secuencialNum < 0) {
      return NextResponse.json(
        {
          error:
            "El último secuencial emitido debe ser un número entero mayor o igual a 0.",
        },
        { status: 400 },
      );
    }

    const ahoraIso = new Date().toISOString();
    const payloadTributario: Record<string, unknown> = {
      [colTitular]: user.id,
      ruc,
      razon_social: razonSocial,
      nombre_comercial: nombreComercial || null,
      direccion_matriz: direccionMatriz,
      obligado_contabilidad: Boolean(tributario.obligado_contabilidad),
      regimen_tributario: regimenTributario,
      ...(esMedico ? { updated_at: ahoraIso } : { fecha_actualizacion: ahoraIso }),
    };

    const { error: errorTrib } = await supabaseAdmin
      .from(tablaTributario)
      .upsert(payloadTributario, { onConflict: colTitular });

    if (errorTrib) {
      throw new Error(`Error guardando perfil tributario: ${errorTrib.message}`);
    }

    const { data: firmaActual } = await supabaseAdmin
      .from("firmas_sri")
      .select("fecha_caducidad, titular_cn, emisor_cn")
      .eq("user_id", user.id)
      .maybeSingle();

    let estadoFirma = firmaActual ? "activa" : "pendiente";
    let estadoConexion = firmaActual ? "conectado" : "desconectado";
    let fechaCaducidadFirma: string | null = firmaActual?.fecha_caducidad ?? null;

    if (firmaFile && firmaFile.size > 0) {
      if (!passwordFirma.trim()) {
        return NextResponse.json(
          { error: "Debes ingresar la contraseña del archivo .p12/.pfx." },
          { status: 400 },
        );
      }

      if (firmaFile.size > 2 * 1024 * 1024) {
        return NextResponse.json(
          { error: "El archivo de firma supera el tamaño máximo permitido (2 MB)." },
          { status: 400 },
        );
      }

      const buffer = Buffer.from(await firmaFile.arrayBuffer());
      const validacion = validateP12Certificate(buffer, passwordFirma);
      const passwordCifrado = encryptSecret(passwordFirma);

      const filePath = `${rolEfectivo}/${user.id}/firma_sri_${Date.now()}.p12`;
      const { error: uploadError } = await supabaseAdmin.storage
        .from("firmas_sri")
        .upload(filePath, buffer, {
          contentType: "application/x-pkcs12",
          upsert: true,
        });

      if (uploadError) {
        throw new Error(
          `No se pudo almacenar la firma en la bóveda privada: ${uploadError.message}`,
        );
      }

      const { error: errorFirmaDb } = await supabaseAdmin
        .from("firmas_sri")
        .upsert(
          {
            user_id: user.id,
            rol: rolEfectivo,
            ruta_firma: filePath,
            password_cifrado: passwordCifrado,
            titular_cn: validacion.titularCn,
            emisor_cn: validacion.emisorCn,
            fecha_caducidad: validacion.fechaCaducidad,
            updated_at: ahoraIso,
          },
          { onConflict: "user_id" },
        );

      if (errorFirmaDb) {
        throw new Error(
          `Error guardando metadatos de firma: ${errorFirmaDb.message}`,
        );
      }

      estadoFirma = "activa";
      estadoConexion = "conectado";
      fechaCaducidadFirma = validacion.fechaCaducidad;
    }

    const payloadConfig: Record<string, unknown> = {
      [colTitular]: user.id,
      establecimiento,
      punto_emision: puntoEmision,
      secuencial_actual: secuencialNum,
      ambiente,
      estado_firma: estadoFirma,
      fecha_caducidad_firma: fechaCaducidadFirma,
      proveedor_nombre: "Conexión Nativa Clinesfera",
      estado_conexion: estadoConexion,
      ...(esMedico ? { updated_at: ahoraIso } : { fecha_actualizacion: ahoraIso }),
    };

    const { error: errorConf } = await supabaseAdmin
      .from(tablaConfig)
      .upsert(payloadConfig, { onConflict: colTitular });

    if (errorConf) {
      throw new Error(`Error guardando configuración SRI: ${errorConf.message}`);
    }

    return NextResponse.json({
      success: true,
      message:
        firmaFile && firmaFile.size > 0
          ? "Identidad tributaria y firma electrónica validadas y cifradas en Bóveda Segura."
          : "Configuración tributaria SRI actualizada correctamente.",
      configuracion: {
        establecimiento,
        punto_emision: puntoEmision,
        secuencial_actual: secuencialNum,
        ambiente,
        estado_firma: estadoFirma,
        fecha_caducidad_firma: fechaCaducidadFirma,
        proveedor_nombre: "Conexión Nativa Clinesfera",
        estado_conexion: estadoConexion,
      },
    });
  } catch (error: unknown) {
    const msg =
      error instanceof Error ? error.message : "Error interno del servidor.";
    console.error("[API SRI ERROR]:", msg);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
