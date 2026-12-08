import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function verificarSuperAdmin(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { error: "No autorizado: falta token de sesión.", status: 401 };
  }

  const token = authHeader.replace("Bearer ", "").trim();
  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(token);

  if (error || !user) {
    return { error: "Sesión inválida o expirada.", status: 401 };
  }

  const adminEmail = (
    process.env.SUPERADMIN_EMAIL ||
    process.env.NEXT_PUBLIC_SUPERADMIN_EMAIL ||
    "pinedaesteban535@gmail.com"
  ).toLowerCase();

  if (user.email?.toLowerCase() !== adminEmail) {
    return {
      error: "Acceso denegado: se requieren privilegios de SuperAdmin.",
      status: 403,
    };
  }

  return { user };
}

export async function POST(request: Request) {
  try {
    const authCheck = await verificarSuperAdmin(request);
    if ("error" in authCheck) {
      return NextResponse.json(
        { error: authCheck.error },
        { status: authCheck.status },
      );
    }

    const { pago_id } = await request.json();
    if (!pago_id) {
      return NextResponse.json(
        { error: "Falta el ID del pago." },
        { status: 400 },
      );
    }

    // 1. Buscar pago
    const { data: pago, error: errPago } = await supabaseAdmin
      .from("pagos")
      .select("*, perfil_psicologo(nombres, apellidos)")
      .eq("id", pago_id)
      .single();

    if (errPago || !pago) {
      throw new Error("Transacción no encontrada en el sistema.");
    }

    if (pago.estado === "confirmado") {
      return NextResponse.json(
        { error: "Este pago ya fue confirmado previamente." },
        { status: 409 },
      );
    }

    if (pago.estado === "rechazado") {
      return NextResponse.json(
        { error: "No se puede aprobar un pago que ya fue rechazado." },
        { status: 409 },
      );
    }

    // 2. Identificar profesional (psicólogo o médico)
    const esMedico = Boolean(pago.medico_id && !pago.psicologo_id);
    const idProfesional: string | null = pago.psicologo_id || pago.medico_id;

    if (!idProfesional) {
      throw new Error(
        `La transacción ${pago_id} es un registro huérfano (sin psicologo_id ni medico_id).`,
      );
    }

    let nombreProfesional = esMedico ? "Médico/a" : "Psicólogo/a";

    if (esMedico) {
      const { data: perfilMed } = await supabaseAdmin
        .from("perfil_medico")
        .select("nombres, apellidos")
        .eq("medico_id", idProfesional)
        .maybeSingle();

      if (perfilMed?.nombres) {
        nombreProfesional =
          `${perfilMed.nombres} ${perfilMed.apellidos || ""}`.trim();
      }
    } else if (pago.perfil_psicologo?.nombres) {
      nombreProfesional =
        `${pago.perfil_psicologo.nombres} ${pago.perfil_psicologo.apellidos || ""}`.trim();
    }

    // 3. Buscar clínica (Tenant) asignada al profesional o crearla automáticamente si no existe
    const { data: tenantUsers, error: errTu } = await supabaseAdmin
      .from("tenant_users")
      .select("tenant_id")
      .eq("usuario_id", idProfesional)
      .limit(1);

    if (errTu) {
      throw new Error(
        "Error consultando la arquitectura clínica: " + errTu.message,
      );
    }

    let tenantId: string;

    if (tenantUsers && tenantUsers.length > 0) {
      tenantId = tenantUsers[0].tenant_id;
    } else {
      const nombreTenant = esMedico
        ? `Consultorio ${nombreProfesional}`
        : `Clínica ${nombreProfesional}`;

      const { data: nuevoTenant, error: errCrearTenant } = await supabaseAdmin
        .from("tenants")
        .insert({
          nombre: nombreTenant,
          estado_suscripcion: "active",
          plan_id: pago.entidad_id,
        })
        .select("id")
        .single();

      if (errCrearTenant || !nuevoTenant) {
        throw new Error(
          `No se pudo crear la clínica automática para ${nombreProfesional}: ${errCrearTenant?.message || "Error desconocido"}`,
        );
      }

      const { error: errVincular } = await supabaseAdmin
        .from("tenant_users")
        .insert({
          tenant_id: nuevoTenant.id,
          usuario_id: idProfesional,
          rol: "owner",
          activo: true,
        });

      if (errVincular) {
        throw new Error(
          `No se pudo vincular al profesional con su clínica: ${errVincular.message}`,
        );
      }

      tenantId = nuevoTenant.id;
    }

    // 4. Máquina de estados estricta (pasar por en_revision)
    if (pago.estado !== "en_revision") {
      const { error: errPaso1 } = await supabaseAdmin
        .from("pagos")
        .update({ estado: "en_revision" })
        .eq("id", pago_id);

      if (errPaso1) {
        throw new Error(`Bloqueo de seguridad (Trigger): ${errPaso1.message}`);
      }
    }

    // 5. Confirmación financiera final (saldando monto_aplicado y fecha_validacion)
    const montoFinal = Number(pago.monto_esperado ?? pago.monto);
    const { error: errorUpdatePago } = await supabaseAdmin
      .from("pagos")
      .update({
        estado: "confirmado",
        monto_aplicado: montoFinal,
        fecha_validacion: new Date().toISOString(),
      })
      .eq("id", pago_id);

    if (errorUpdatePago) {
      throw new Error(
        `Fallo durante la confirmación financiera: ${errorUpdatePago.message}`,
      );
    }

    // 6. Determinar ciclo real (mensual = 30 días, anual = 365 días)
    let cicloPago: "mensual" | "anual" =
      pago.ciclo === "anual" ? "anual" : "mensual";

    if (!pago.ciclo) {
      const { data: planInfo } = await supabaseAdmin
        .from("planes")
        .select("precio_anual")
        .eq("id", pago.entidad_id)
        .maybeSingle();

      if (
        planInfo &&
        Math.abs(montoFinal - Number(planInfo.precio_anual)) < 0.01
      ) {
        cicloPago = "anual";
      }
    }

    const diasDuracion = cicloPago === "anual" ? 365 : 30;
    const ahora = new Date();

    // 7. Activar o extender suscripción del tenant
    const { data: subExistente, error: errSubQuery } = await supabaseAdmin
      .from("tenant_subscriptions")
      .select("id, estado, ciclo_fin")
      .eq("tenant_id", tenantId)
      .maybeSingle();

    if (errSubQuery) {
      throw new Error(
        `Error verificando suscripción existente: ${errSubQuery.message}`,
      );
    }

    const finActual = subExistente?.ciclo_fin
      ? new Date(subExistente.ciclo_fin)
      : null;
    const baseCalculo =
      subExistente?.estado === "active" && finActual && finActual > ahora
        ? finActual
        : ahora;

    const fechaInicio =
      subExistente?.estado === "active" && finActual && finActual > ahora
        ? undefined
        : ahora.toISOString();
    const fechaFin = new Date(
      baseCalculo.getTime() + diasDuracion * 24 * 60 * 60 * 1000,
    ).toISOString();

    if (subExistente) {
      const payloadSub: Record<string, string> = {
        estado: "active",
        plan_id: pago.entidad_id,
        ciclo_fin: fechaFin,
      };
      if (fechaInicio) payloadSub.ciclo_inicio = fechaInicio;

      const { error: errSub } = await supabaseAdmin
        .from("tenant_subscriptions")
        .update(payloadSub)
        .eq("id", subExistente.id);

      if (errSub) {
        throw new Error(`Fallo actualizando la suscripción: ${errSub.message}`);
      }
    } else {
      const { error: errSub } = await supabaseAdmin
        .from("tenant_subscriptions")
        .insert({
          tenant_id: tenantId,
          plan_id: pago.entidad_id,
          estado: "active",
          ciclo_inicio: ahora.toISOString(),
          ciclo_fin: fechaFin,
        });

      if (errSub) {
        throw new Error(`Fallo creando la suscripción SaaS: ${errSub.message}`);
      }
    }
    await supabaseAdmin
      .from("tenants")
      .update({
        estado_suscripcion: "active",
        plan_id: pago.entidad_id,
        actualizado_el: ahora.toISOString(),
      })
      .eq("id", tenantId);
    const { error: errSyncTenant } = await supabaseAdmin
      .from("tenants")
      .update({
        estado_suscripcion: "active",
        plan_id: pago.entidad_id,
        actualizado_el: ahora.toISOString(),
      })
      .eq("id", tenantId);

    if (errSyncTenant) {
      throw new Error(
        `Suscripción activada, pero falló la sincronización de tenants: ${errSyncTenant.message}`,
      );
    }
    // 8. Registro de auditoría explícito con ciclo y nueva fecha fin
    await supabaseAdmin.from("payment_status_history").insert({
      pago_id,
      estado_anterior: pago.estado,
      estado_nuevo: "confirmado",
      usuario_accion: authCheck.user.id,
      observacion: `SuperAdmin activó suscripción ${cicloPago} (${diasDuracion} días, vigente hasta ${fechaFin.slice(0, 10)}) para ${esMedico ? "Médico" : "Psicólogo"}: ${nombreProfesional}.`,
    });

    return NextResponse.json({
      success: true,
      mensaje: `Suscripción ${cicloPago} activada con éxito para ${nombreProfesional} (vigente hasta ${fechaFin.slice(0, 10)}).`,
    });
  } catch (error: unknown) {
    let msg = "Error crítico en el servidor de facturación.";
    if (error instanceof Error) msg = error.message;
    else if (typeof error === "object" && error !== null && "message" in error)
      msg = String((error as { message: unknown }).message);

    console.error("[ERROR API APROBACIÓN]:", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
