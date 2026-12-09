import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

export async function POST(request: Request) {
  let usuarioCreadoId: string | null = null;

  try {
    // 1. Validar sesión
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const token = authHeader.replace("Bearer ", "").trim();
    const {
      data: { user: titular },
      error: authError,
    } = await supabaseAdmin.auth.getUser(token);

    if (authError || !titular) {
      return NextResponse.json({ error: "Sesión inválida" }, { status: 401 });
    }

    // 2. Determinar tipo real del titular (solo Médicos o Psicólogos pueden crear Equipo Administrativo)
    const emailTitular = (titular.email || "").toLowerCase();
    const [{ data: rolTitular }, { data: perfilMed }, { data: perfilPsi }] =
      await Promise.all([
        supabaseAdmin
          .from("roles_usuarios")
          .select("rol")
          .eq("correo", emailTitular)
          .maybeSingle(),
        supabaseAdmin
          .from("perfil_medico")
          .select("medico_id")
          .eq("medico_id", titular.id)
          .maybeSingle(),
        supabaseAdmin
          .from("perfil_psicologo")
          .select("psicologo_id")
          .eq("psicologo_id", titular.id)
          .maybeSingle(),
      ]);

    const rolNormalizado = (rolTitular?.rol || "").toLowerCase().trim();
    let tipoTitular: "medico" | "psicologo" | null = null;

    if (rolNormalizado === "medico" || perfilMed) {
      tipoTitular = "medico";
    } else if (rolNormalizado === "psicologo" || perfilPsi) {
      tipoTitular = "psicologo";
    }

    if (!tipoTitular) {
      return NextResponse.json(
        {
          error:
            "Acceso denegado: solo médicos o psicólogos pueden crear cuentas de Equipo Administrativo.",
        },
        { status: 403 },
      );
    }

    const esMedico = tipoTitular === "medico";

    // 3. Validar datos del nuevo miembro
    const body = await request.json();
    const nombreLimpio = String(body.nombre || "").trim();
    const emailLimpio = String(body.email || "")
      .trim()
      .toLowerCase();
    const password = String(body.password || "");

    if (nombreLimpio.length < 2 || !emailLimpio || password.length < 6) {
      return NextResponse.json(
        {
          error:
            "Completa nombre, correo válido y contraseña de al menos 6 caracteres.",
        },
        { status: 400 },
      );
    }

    if (emailLimpio === emailTitular) {
      return NextResponse.json(
        {
          error:
            "No puedes usar tu propio correo para crear una cuenta administrativa.",
        },
        { status: 400 },
      );
    }

    // 4. Crear usuario en Supabase Auth
    const { data: authData, error: createError } =
      await supabaseAdmin.auth.admin.createUser({
        email: emailLimpio,
        password,
        email_confirm: true,
        user_metadata: {
          rol: "equipo_administrativo",
          nombre: nombreLimpio,
        },
      });

    if (createError) {
      if (
        createError.message.toLowerCase().includes("already") ||
        createError.message.toLowerCase().includes("ya está") ||
        createError.status === 422
      ) {
        return NextResponse.json(
          {
            error:
              "Este correo ya está registrado en Clinesfera. Usa la opción 'Generar Código de Invitación' abajo para vincularlo de forma segura.",
          },
          { status: 409 },
        );
      }
      throw createError;
    }

    usuarioCreadoId = authData.user.id;

    // 5. Registrar o actualizar rol maestro en roles_usuarios
    const { data: rolExistente } = await supabaseAdmin
      .from("roles_usuarios")
      .select("id")
      .eq("correo", emailLimpio)
      .maybeSingle();

    if (rolExistente) {
      const { error: errUpdateRol } = await supabaseAdmin
        .from("roles_usuarios")
        .update({
          rol: "equipo_administrativo",
          nombre: nombreLimpio,
        })
        .eq("id", rolExistente.id);

      if (errUpdateRol) throw errUpdateRol;
    } else {
      const { error: errInsertRol } = await supabaseAdmin
        .from("roles_usuarios")
        .insert({
          correo: emailLimpio,
          rol: "equipo_administrativo",
          nombre: nombreLimpio,
        });

      if (errInsertRol) throw errInsertRol;
    }

    // 6. Crear vínculo 1-a-1 estricto en perfil_secretaria
    const { error: perfilError } = await supabaseAdmin
      .from("perfil_secretaria")
      .insert({
        id: usuarioCreadoId,
        medico_id: esMedico ? titular.id : null,
        psicologo_id: esMedico ? null : titular.id,
        nombre: nombreLimpio,
        correo: emailLimpio,
        estado: "activo",
      });

    if (perfilError) throw perfilError;

    // 7. Sincronizar tabla puente legacy solo para psicólogos
    if (!esMedico) {
      const { error: vinculacionError } = await supabaseAdmin
        .from("secretaria_psicologo")
        .insert({
          secretaria_id: usuarioCreadoId,
          psicologo_id: titular.id,
        });

      if (vinculacionError) throw vinculacionError;
    }

    // 8. Vincular al tenant del titular si existe
    const { data: tenantData } = await supabaseAdmin
      .from("tenant_users")
      .select("tenant_id")
      .eq("usuario_id", titular.id)
      .limit(1)
      .maybeSingle();

    if (tenantData?.tenant_id) {
      await supabaseAdmin.from("tenant_users").insert({
        tenant_id: tenantData.tenant_id,
        usuario_id: usuarioCreadoId,
        rol: "receptionist",
        activo: true,
      });
    }

    // Éxito: no ejecutar rollback
    const idFinal = usuarioCreadoId;
    usuarioCreadoId = null;

    return NextResponse.json({
      mensaje:
        "Cuenta de Equipo Administrativo creada y vinculada exclusivamente a tu consultorio.",
      usuario_id: idFinal,
      tipo_titular: tipoTitular,
    });
  } catch (error: unknown) {
    // Rollback automático si falló BD tras crear el usuario en Auth
    if (usuarioCreadoId) {
      await supabaseAdmin
        .from("secretaria_psicologo")
        .delete()
        .eq("secretaria_id", usuarioCreadoId);
      await supabaseAdmin
        .from("perfil_secretaria")
        .delete()
        .eq("id", usuarioCreadoId);
      await supabaseAdmin.auth.admin.deleteUser(usuarioCreadoId);
    }

    const msj =
      error instanceof Error ? error.message : "Error interno del servidor";
    console.error("[API Crear Equipo Administrativo]:", msj);
    return NextResponse.json({ error: msj }, { status: 500 });
  }
}
