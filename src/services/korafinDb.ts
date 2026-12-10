import { getSupabaseClient } from "../lib/supabase";
import type {
  Card,
  Category,
  HouseholdInvitation,
  HouseholdMember,
  LearnedHabit,
  Transaction,
  UserProfile,
  WorkspaceSnapshot,
} from "../types";
import { toIsoDate } from "../utils/finance";

function requireClient() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      "Faltan configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en las variables de entorno."
    );
  }
  return client;
}

function extractErrorInfo(err: unknown): { message: string; code: string } {
  if (err instanceof Error) {
    return { message: err.message, code: "" };
  }
  if (err && typeof err === "object") {
    const obj = err as {
      message?: unknown;
      error_description?: unknown;
      details?: unknown;
      code?: unknown;
    };
    const message =
      (typeof obj.message === "string" && obj.message) ||
      (typeof obj.error_description === "string" && obj.error_description) ||
      (typeof obj.details === "string" && obj.details) ||
      "";
    const code = typeof obj.code === "string" ? obj.code : "";
    return { message, code };
  }
  return { message: typeof err === "string" ? err : "", code: "" };
}

export function translateSupabaseError(err: unknown, fallback: string): string {
  const { message: raw, code } = extractErrorInfo(err);
  const lower = raw.toLowerCase();

  if (
    code === "PGRST205" ||
    lower.includes("could not find the table") ||
    lower.includes("does not exist")
  ) {
    return "Faltan crear las tablas en tu proyecto Supabase. Ejecutá el archivo supabase/schema.sql en el SQL Editor de Supabase.";
  }
  if (code === "PGRST116" || lower.includes("json object requested, multiple (or no) rows returned")) {
    return "Tu cuenta todavía no tiene un perfil u hogar inicializado. Ejecutá supabase/schema.sql en Supabase y tocá Reintentar.";
  }
  if (lower.includes("invalid login credentials")) {
    return "Email o contraseña incorrectos.";
  }
  if (lower.includes("user already registered")) {
    return "Ya existe una cuenta registrada con este correo electrónico.";
  }
  if (lower.includes("email not confirmed")) {
    return "Confirmá tu correo electrónico antes de ingresar.";
  }
  if (lower.includes("password should be at least")) {
    return "La contraseña debe tener al menos 6 caracteres.";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Se alcanzó temporalmente el límite de intentos. Esperá unos minutos y volvé a probar.";
  }
  if (lower.includes("máximo de 2 miembros") || lower.includes("límite de 2 integrantes")) {
    return "Cada hogar compartido admite un máximo de 2 integrantes en esta versión.";
  }
  if (lower.includes("invitación no existe") || lower.includes("ya no está pendiente")) {
    return "La invitación no existe o ya no está pendiente.";
  }
  if (lower.includes("otro correo electrónico")) {
    return "Esta invitación corresponde a otro correo electrónico.";
  }
  if (lower.includes("no pertenece a este hogar")) {
    return "La categoría o tarjeta seleccionada no pertenece a este hogar.";
  }
  if (lower.includes("autor original del registro")) {
    return "Solo quien creó este movimiento o el administrador puede modificarlo.";
  }
  if (code === "42501" || lower.includes("permission denied for table")) {
    return "Faltan permisos SQL sobre las tablas en Supabase. Ejecutá nuevamente supabase/schema.sql (incluye los GRANT al rol authenticated) y tocá Reintentar.";
  }
  if (lower.includes("row-level security")) {
    return "No tenés permisos para modificar este registro en el hogar.";
  }
  if (lower.includes("faltan configurar vite_supabase")) {
    return raw;
  }
  return fallback;
}

export async function fetchWorkspaceSnapshot(
  userId: string,
  userEmail: string
): Promise<WorkspaceSnapshot> {
  const client = requireClient();

  let { data: userRow, error: userErr } = await client
    .from("usuarios")
    .select("id, nombre, email")
    .eq("id", userId)
    .maybeSingle();

  if (userErr) {
    throw new Error(
      translateSupabaseError(
        userErr,
        "No encontramos tu perfil en la tabla usuarios. Verificá que ejecutaste supabase/schema.sql."
      )
    );
  }

  let { data: membershipRow, error: memErr } = await client
    .from("miembros_hogar")
    .select("hogar_id, rol, hogares(id, nombre, dia_proximo_sueldo, ingreso_mensual_esperado)")
    .eq("usuario_id", userId)
    .limit(1)
    .maybeSingle();

  if (memErr) {
    throw new Error(
      translateSupabaseError(memErr, "No se encontró un hogar asociado a tu cuenta.")
    );
  }

  // Si la cuenta se creó antes de ejecutar schema.sql, intentamos inicializar su hogar automáticamente
  if (!userRow || !membershipRow) {
    const { error: initErr } = await client.rpc("asegurar_hogar_usuario");
    if (initErr) {
      throw new Error(
        translateSupabaseError(
          initErr,
          "Tu cuenta se autenticó, pero falta inicializar su perfil y hogar. Ejecutá el archivo supabase/schema.sql actualizado en el SQL Editor de Supabase."
        )
      );
    }

    const [retryUser, retryMem] = await Promise.all([
      client.from("usuarios").select("id, nombre, email").eq("id", userId).maybeSingle(),
      client
        .from("miembros_hogar")
        .select("hogar_id, rol, hogares(id, nombre, dia_proximo_sueldo, ingreso_mensual_esperado)")
        .eq("usuario_id", userId)
        .limit(1)
        .maybeSingle(),
    ]);

    if (retryUser.error || !retryUser.data) {
      throw new Error(
        translateSupabaseError(
          retryUser.error,
          "No se pudo inicializar el perfil de usuario en Supabase."
        )
      );
    }
    if (retryMem.error || !retryMem.data) {
      throw new Error(
        translateSupabaseError(
          retryMem.error,
          "No se pudo inicializar el hogar compartido en Supabase."
        )
      );
    }

    userRow = retryUser.data;
    membershipRow = retryMem.data;
  }

  const hogarId = membershipRow.hogar_id as string;
  const hogarDataRaw = membershipRow.hogares as unknown as
    | {
        id: string;
        nombre: string;
        dia_proximo_sueldo: number;
        ingreso_mensual_esperado: number;
      }
    | Array<{
        id: string;
        nombre: string;
        dia_proximo_sueldo: number;
        ingreso_mensual_esperado: number;
      }>;

  const hogarData = Array.isArray(hogarDataRaw) ? hogarDataRaw[0] : hogarDataRaw;

  const [
    membersRes,
    categoriesRes,
    cardsRes,
    transactionsRes,
    habitsRes,
    outgoingInvRes,
    incomingInvRes,
  ] = await Promise.all([
    client
      .from("miembros_hogar")
      .select("usuario_id, rol, usuarios(id, nombre, email)")
      .eq("hogar_id", hogarId),
    client
      .from("categorias")
      .select("id, nombre, tipo, es_sistema")
      .eq("hogar_id", hogarId)
      .is("deleted_at", null)
      .order("nombre", { ascending: true }),
    client
      .from("tarjetas")
      .select("id, nombre, banco, red, ultimos4, fecha_cierre, fecha_vencimiento, titular")
      .eq("hogar_id", hogarId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    client
      .from("movimientos")
      .select(
        "id, tipo, importe, descripcion, comercio, categoria_id, tarjeta_id, compra_cuota_id, cuotas, fecha, creado_por, origen_voz, habito_aplicado"
      )
      .eq("hogar_id", hogarId)
      .is("deleted_at", null)
      .order("fecha", { ascending: false }),
    client
      .from("habitos_consumo")
      .select("id, palabra_clave, categoria_id, tarjeta_id, veces_aplicado, updated_at")
      .eq("hogar_id", hogarId)
      .order("veces_aplicado", { ascending: false }),
    client
      .from("invitaciones_hogar")
      .select("id, hogar_id, email_invitado, estado, created_at")
      .eq("hogar_id", hogarId)
      .eq("estado", "pendiente")
      .order("created_at", { ascending: false }),
    client
      .from("invitaciones_hogar")
      .select("id, hogar_id, email_invitado, estado, created_at")
      .ilike("email_invitado", userEmail)
      .eq("estado", "pendiente")
      .order("created_at", { ascending: false }),
  ]);

  if (membersRes.error) throw new Error(translateSupabaseError(membersRes.error, "Error cargando miembros."));
  if (categoriesRes.error) throw new Error(translateSupabaseError(categoriesRes.error, "Error cargando categorías."));
  if (cardsRes.error) throw new Error(translateSupabaseError(cardsRes.error, "Error cargando tarjetas."));
  if (transactionsRes.error) throw new Error(translateSupabaseError(transactionsRes.error, "Error cargando movimientos."));
  if (habitsRes.error) throw new Error(translateSupabaseError(habitsRes.error, "Error cargando hábitos."));

  const members: HouseholdMember[] = (membersRes.data ?? []).map((row) => {
    const uRaw = row.usuarios as unknown as
      | { id: string; nombre: string; email: string }
      | Array<{ id: string; nombre: string; email: string }>;
    const u = Array.isArray(uRaw) ? uRaw[0] : uRaw;
    return {
      usuarioId: row.usuario_id as string,
      nombre: u?.nombre ?? "Integrante",
      email: u?.email ?? "",
      rol: (row.rol as "admin" | "pareja") ?? "pareja",
    };
  });

  const memberNameMap = new Map(members.map((m) => [m.usuarioId, m.nombre.split(" ")[0]]));
  const partner = members.find((m) => m.usuarioId !== userId);

  const profile: UserProfile = {
    id: userRow.id as string,
    hogarId,
    hogarNombre: hogarData?.nombre ?? "Nuestro hogar",
    name: userRow.nombre as string,
    email: userRow.email as string,
    role: (membershipRow.rol as "admin" | "pareja") ?? "admin",
    members,
    partnerName: partner?.nombre ?? "",
    partnerEmail: partner?.email ?? "",
    sharedAccountActive: members.length > 1,
    nextPaydayDay: Number(hogarData?.dia_proximo_sueldo ?? 28),
    monthlyIncomeGoal: Number(hogarData?.ingreso_mensual_esperado ?? 0),
  };

  const categories: Category[] = (categoriesRes.data ?? []).map((c) => ({
    id: c.id as string,
    name: c.nombre as string,
    type: c.tipo as "gasto" | "ingreso" | "ambos",
    isSystem: Boolean(c.es_sistema),
  }));

  const cards: Card[] = (cardsRes.data ?? []).map((c) => ({
    id: c.id as string,
    name: c.nombre as string,
    bank: c.banco as string,
    network: c.red as "Visa" | "Mastercard" | "Amex",
    last4: c.ultimos4 as string,
    closingDay: Number(c.fecha_cierre),
    dueDay: Number(c.fecha_vencimiento),
    ownerName: c.titular as string,
  }));

  const transactions: Transaction[] = (transactionsRes.data ?? []).map((t) => ({
    id: t.id as string,
    type: t.tipo as "gasto" | "ingreso",
    amount: Number(t.importe),
    description: t.descripcion as string,
    merchant: (t.comercio as string) || "",
    categoryId: t.categoria_id as string,
    cardId: (t.tarjeta_id as string | null) ?? null,
    compraCuotaId: (t.compra_cuota_id as string | null) ?? null,
    installments: Number(t.cuotas ?? 1),
    date: String(t.fecha).slice(0, 10),
    authorId: t.creado_por as string,
    authorName: memberNameMap.get(t.creado_por as string) ?? (userRow.nombre as string).split(" ")[0],
    fromVoice: Boolean(t.origen_voz),
    learnedHabitUsed: Boolean(t.habito_aplicado),
  }));

  const learnedHabits: LearnedHabit[] = (habitsRes.data ?? []).map((h) => ({
    id: h.id as string,
    keyword: h.palabra_clave as string,
    categoryId: h.categoria_id as string,
    cardId: (h.tarjeta_id as string | null) ?? null,
    timesApplied: Number(h.veces_aplicado ?? 1),
    updatedAt: String(h.updated_at).slice(0, 10),
  }));

  const outgoingInvitations: HouseholdInvitation[] = (outgoingInvRes.data ?? []).map((i) => ({
    id: i.id as string,
    hogarId: i.hogar_id as string,
    emailInvitado: i.email_invitado as string,
    estado: i.estado as "pendiente" | "aceptada" | "revocada",
    createdAt: String(i.created_at).slice(0, 10),
  }));

  const incomingInvitations: HouseholdInvitation[] = (incomingInvRes.data ?? [])
    .filter((i) => i.hogar_id !== hogarId)
    .map((i) => ({
      id: i.id as string,
      hogarId: i.hogar_id as string,
      emailInvitado: i.email_invitado as string,
      estado: i.estado as "pendiente" | "aceptada" | "revocada",
      createdAt: String(i.created_at).slice(0, 10),
    }));

  return {
    profile,
    categories,
    cards,
    transactions,
    learnedHabits,
    outgoingInvitations,
    incomingInvitations,
  };
}

export async function createTransactionInDb(params: {
  hogarId: string;
  userId: string;
  tx: Omit<Transaction, "id">;
  learnHabit?: { keyword: string; categoryId: string; cardId: string | null };
}): Promise<void> {
  const client = requireClient();
  const { hogarId, userId, tx, learnHabit } = params;

  let compraCuotaId: string | null = null;
  if (tx.type === "gasto" && tx.cardId && tx.installments > 1) {
    const valorCuota = Number((tx.amount / tx.installments).toFixed(2));
    const { data: cuotaRow, error: cuotaErr } = await client
      .from("compras_cuotas")
      .insert({
        hogar_id: hogarId,
        tarjeta_id: tx.cardId,
        descripcion: tx.description,
        importe_total: tx.amount,
        cuotas_totales: tx.installments,
        cuotas_restantes: tx.installments,
        valor_cuota: valorCuota,
        fecha_compra: tx.date,
        creado_por: userId,
      })
      .select("id")
      .single();

    if (cuotaErr) {
      throw new Error(translateSupabaseError(cuotaErr, "No se pudo registrar la compra en cuotas."));
    }
    compraCuotaId = cuotaRow.id as string;
  }

  const { error: txErr } = await client.from("movimientos").insert({
    hogar_id: hogarId,
    tipo: tx.type,
    importe: tx.amount,
    descripcion: tx.description,
    comercio: tx.merchant,
    categoria_id: tx.categoryId,
    medio_pago: tx.cardId ? "tarjeta" : "contado",
    tarjeta_id: tx.cardId,
    compra_cuota_id: compraCuotaId,
    cuotas: tx.installments,
    fecha: tx.date,
    creado_por: userId,
    origen_voz: Boolean(tx.fromVoice),
    habito_aplicado: Boolean(tx.learnedHabitUsed),
  });

  if (txErr) {
    if (compraCuotaId) {
      await client
        .from("compras_cuotas")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", compraCuotaId);
    }
    throw new Error(translateSupabaseError(txErr, "No se pudo guardar el movimiento."));
  }

  if (learnHabit && learnHabit.keyword.trim().length >= 3) {
    await client.rpc("registrar_habito_consumo", {
      p_hogar_id: hogarId,
      p_palabra_clave: learnHabit.keyword.trim(),
      p_categoria_id: learnHabit.categoryId,
      p_tarjeta_id: learnHabit.cardId,
    });
  }
}

export async function updateTransactionCategoryInDb(params: {
  hogarId: string;
  txId: string;
  newCategoryId: string;
  keyword: string;
  cardId: string | null;
}): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from("movimientos")
    .update({ categoria_id: params.newCategoryId })
    .eq("id", params.txId);

  if (error) {
    throw new Error(translateSupabaseError(error, "No se pudo actualizar la categoría."));
  }

  if (params.keyword.trim().length >= 3) {
    await client.rpc("registrar_habito_consumo", {
      p_hogar_id: params.hogarId,
      p_palabra_clave: params.keyword.trim(),
      p_categoria_id: params.newCategoryId,
      p_tarjeta_id: params.cardId,
    });
  }
}

export async function softDeleteTransactionInDb(
  txId: string,
  compraCuotaId?: string | null
): Promise<void> {
  const client = requireClient();
  const nowIso = new Date().toISOString();

  const { error } = await client
    .from("movimientos")
    .update({ deleted_at: nowIso })
    .eq("id", txId);

  if (error) {
    throw new Error(translateSupabaseError(error, "No se pudo eliminar el movimiento."));
  }

  if (compraCuotaId) {
    const { error: cuotaDelErr } = await client
      .from("compras_cuotas")
      .update({ deleted_at: nowIso })
      .eq("id", compraCuotaId);
    if (cuotaDelErr) {
      throw new Error(translateSupabaseError(cuotaDelErr, "No se pudo eliminar la compra en cuotas asociada."));
    }
  }
}

export async function createCardInDb(
  hogarId: string,
  card: Omit<Card, "id">
): Promise<void> {
  const client = requireClient();
  const { error } = await client.from("tarjetas").insert({
    hogar_id: hogarId,
    nombre: card.name,
    banco: card.bank,
    red: card.network,
    ultimos4: card.last4,
    fecha_cierre: card.closingDay,
    fecha_vencimiento: card.dueDay,
    titular: card.ownerName,
  });

  if (error) {
    throw new Error(translateSupabaseError(error, "No se pudo dar de alta la tarjeta."));
  }
}

export async function softDeleteCardInDb(cardId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from("tarjetas")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", cardId);

  if (error) {
    throw new Error(translateSupabaseError(error, "No se pudo eliminar la tarjeta."));
  }
}

export async function createCategoryInDb(
  hogarId: string,
  name: string,
  type: "gasto" | "ingreso"
): Promise<void> {
  const client = requireClient();
  const { error } = await client.from("categorias").insert({
    hogar_id: hogarId,
    nombre: name,
    tipo: type,
    es_sistema: false,
  });

  if (error) {
    throw new Error(translateSupabaseError(error, "No se pudo crear la categoría."));
  }
}

export async function softDeleteCategoryInDb(
  categoryId: string,
  fallbackCategoryId: string
): Promise<void> {
  const client = requireClient();

  const { error: movErr } = await client
    .from("movimientos")
    .update({ categoria_id: fallbackCategoryId })
    .eq("categoria_id", categoryId);

  if (movErr) {
    throw new Error(translateSupabaseError(movErr, "No se pudieron reasignar los movimientos de la categoría."));
  }

  const { error: habitErr } = await client
    .from("habitos_consumo")
    .update({ categoria_id: fallbackCategoryId })
    .eq("categoria_id", categoryId);

  if (habitErr) {
    throw new Error(translateSupabaseError(habitErr, "No se pudieron reasignar los hábitos de la categoría."));
  }

  const { error } = await client
    .from("categorias")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", categoryId);

  if (error) {
    throw new Error(translateSupabaseError(error, "No se pudo eliminar la categoría."));
  }
}

export async function deleteHabitInDb(habitId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from("habitos_consumo")
    .delete()
    .eq("id", habitId);

  if (error) {
    throw new Error(translateSupabaseError(error, "No se pudo eliminar el hábito."));
  }
}

export async function updateProfileAndHouseholdInDb(params: {
  userId: string;
  hogarId: string;
  nombre: string;
  hogarNombre: string;
  nextPaydayDay: number;
  monthlyIncomeGoal: number;
}): Promise<void> {
  const client = requireClient();

  const { error: uErr } = await client
    .from("usuarios")
    .update({ nombre: params.nombre })
    .eq("id", params.userId);

  if (uErr) {
    throw new Error(translateSupabaseError(uErr, "No se pudo actualizar tu perfil."));
  }

  const { error: hErr } = await client
    .from("hogares")
    .update({
      nombre: params.hogarNombre,
      dia_proximo_sueldo: params.nextPaydayDay,
      ingreso_mensual_esperado: params.monthlyIncomeGoal,
    })
    .eq("id", params.hogarId);

  if (hErr) {
    throw new Error(translateSupabaseError(hErr, "No se pudo actualizar la configuración del hogar."));
  }
}

export async function createPartnerInvitationInDb(params: {
  hogarId: string;
  userId: string;
  partnerEmail: string;
}): Promise<void> {
  const client = requireClient();
  const { error } = await client.from("invitaciones_hogar").insert({
    hogar_id: params.hogarId,
    email_invitado: params.partnerEmail.trim().toLowerCase(),
    invitado_por: params.userId,
    estado: "pendiente",
  });

  if (error) {
    throw new Error(translateSupabaseError(error, "No se pudo enviar la invitación."));
  }
}

export async function revokeInvitationInDb(invitationId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from("invitaciones_hogar")
    .update({ estado: "revocada" })
    .eq("id", invitationId);

  if (error) {
    throw new Error(translateSupabaseError(error, "No se pudo revocar la invitación."));
  }
}

export async function acceptInvitationInDb(invitationId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc("aceptar_invitacion_hogar", {
    p_invitacion_id: invitationId,
  });

  if (error) {
    throw new Error(translateSupabaseError(error, "No se pudo aceptar la invitación."));
  }
}

export async function seedSampleDataInDb(params: {
  hogarId: string;
  userId: string;
  userName: string;
  categories: Category[];
}): Promise<void> {
  const client = requireClient();
  const { hogarId, userId, userName, categories } = params;

  const findCat = (nameMatch: string) =>
    categories.find((c) => c.name.toLowerCase().includes(nameMatch.toLowerCase()))?.id ??
    categories[0]?.id;

  const daysAgo = (d: number) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - d);
    return toIsoDate(dt);
  };

  // Update household expected salary if still 0
  await client
    .from("hogares")
    .update({
      dia_proximo_sueldo: 28,
      ingreso_mensual_esperado: 2450000,
    })
    .eq("id", hogarId);

  // Create 2 sample cards
  const { data: insertedCards, error: cardErr } = await client
    .from("tarjetas")
    .insert([
      {
        hogar_id: hogarId,
        nombre: "Visa Platinum",
        banco: "BBVA",
        red: "Visa",
        ultimos4: "4821",
        fecha_cierre: 18,
        fecha_vencimiento: 24,
        titular: userName.split(" ")[0] || "Titular",
      },
      {
        hogar_id: hogarId,
        nombre: "Mastercard Black",
        banco: "Galicia",
        red: "Mastercard",
        ultimos4: "9034",
        fecha_cierre: 25,
        fecha_vencimiento: 5,
        titular: "Compartida",
      },
    ])
    .select("id, nombre");

  if (cardErr || !insertedCards?.length) {
    throw new Error(translateSupabaseError(cardErr, "Error al cargar tarjetas de ejemplo."));
  }

  const visaId = insertedCards[0].id as string;
  const mcId = insertedCards[1]?.id ?? visaId;

  // Create sample installment purchases
  const { data: cuotasRows, error: cuotasErr } = await client
    .from("compras_cuotas")
    .insert([
      {
        hogar_id: hogarId,
        tarjeta_id: visaId,
        descripcion: "Lavarropas inverter en cuotas",
        importe_total: 360000,
        cuotas_totales: 6,
        cuotas_restantes: 5,
        valor_cuota: 60000,
        fecha_compra: daysAgo(42),
        creado_por: userId,
      },
      {
        hogar_id: hogarId,
        tarjeta_id: mcId,
        descripcion: "Zapatillas running",
        importe_total: 180000,
        cuotas_totales: 3,
        cuotas_restantes: 2,
        valor_cuota: 60000,
        fecha_compra: daysAgo(19),
        creado_por: userId,
      },
    ])
    .select("id");

  if (cuotasErr) {
    throw new Error(translateSupabaseError(cuotasErr, "Error al cargar compras en cuotas de ejemplo."));
  }

  const catSueldo = findCat("sueldo");
  const catHogar = findCat("hogar");
  const catCompras = findCat("compras");
  const catSuper = findCat("supermercado");
  const catSalidas = findCat("salidas");
  const catTransp = findCat("transporte");

  const { error: movErr } = await client.from("movimientos").insert([
    {
      hogar_id: hogarId,
      tipo: "ingreso",
      importe: 1320000,
      descripcion: "Sueldo mensual principal",
      comercio: "Empleador",
      categoria_id: catSueldo,
      medio_pago: "contado",
      tarjeta_id: null,
      cuotas: 1,
      fecha: daysAgo(12),
      creado_por: userId,
    },
    {
      hogar_id: hogarId,
      tipo: "ingreso",
      importe: 1130000,
      descripcion: "Sueldo mensual compartido",
      comercio: "Estudio Norte",
      categoria_id: catSueldo,
      medio_pago: "contado",
      tarjeta_id: null,
      cuotas: 1,
      fecha: daysAgo(11),
      creado_por: userId,
    },
    {
      hogar_id: hogarId,
      tipo: "gasto",
      importe: 420000,
      descripcion: "Alquiler y expensas departamento",
      comercio: "Consorcio",
      categoria_id: catHogar,
      medio_pago: "contado",
      tarjeta_id: null,
      cuotas: 1,
      fecha: daysAgo(10),
      creado_por: userId,
    },
    {
      hogar_id: hogarId,
      tipo: "gasto",
      importe: 360000,
      descripcion: "Lavarropas inverter en cuotas",
      comercio: "Frávega",
      categoria_id: catCompras,
      medio_pago: "tarjeta",
      tarjeta_id: visaId,
      compra_cuota_id: cuotasRows?.[0]?.id ?? null,
      cuotas: 6,
      fecha: daysAgo(42),
      creado_por: userId,
    },
    {
      hogar_id: hogarId,
      tipo: "gasto",
      importe: 180000,
      descripcion: "Zapatillas running",
      comercio: "Dexter",
      categoria_id: catCompras,
      medio_pago: "tarjeta",
      tarjeta_id: mcId,
      compra_cuota_id: cuotasRows?.[1]?.id ?? null,
      cuotas: 3,
      fecha: daysAgo(19),
      creado_por: userId,
    },
    {
      hogar_id: hogarId,
      tipo: "gasto",
      importe: 84500,
      descripcion: "Compra semanal Carrefour",
      comercio: "Carrefour",
      categoria_id: catSuper,
      medio_pago: "tarjeta",
      tarjeta_id: visaId,
      cuotas: 1,
      fecha: daysAgo(3),
      creado_por: userId,
      origen_voz: true,
      habito_aplicado: true,
    },
    {
      hogar_id: hogarId,
      tipo: "gasto",
      importe: 24800,
      descripcion: "Merienda en Café Martínez",
      comercio: "Café Martínez",
      categoria_id: catSalidas,
      medio_pago: "contado",
      tarjeta_id: null,
      cuotas: 1,
      fecha: daysAgo(1),
      creado_por: userId,
      origen_voz: true,
      habito_aplicado: true,
    },
    {
      hogar_id: hogarId,
      tipo: "gasto",
      importe: 46000,
      descripcion: "Carga nafta YPF",
      comercio: "YPF",
      categoria_id: catTransp,
      medio_pago: "tarjeta",
      tarjeta_id: mcId,
      cuotas: 1,
      fecha: daysAgo(2),
      creado_por: userId,
      origen_voz: true,
      habito_aplicado: true,
    },
  ]);

  if (movErr) {
    throw new Error(translateSupabaseError(movErr, "Error al cargar movimientos de ejemplo."));
  }

  // Upsert learned habits
  await Promise.all([
    client.rpc("registrar_habito_consumo", {
      p_hogar_id: hogarId,
      p_palabra_clave: "carrefour",
      p_categoria_id: catSuper,
      p_tarjeta_id: visaId,
    }),
    client.rpc("registrar_habito_consumo", {
      p_hogar_id: hogarId,
      p_palabra_clave: "café martínez",
      p_categoria_id: catSalidas,
      p_tarjeta_id: null,
    }),
    client.rpc("registrar_habito_consumo", {
      p_hogar_id: hogarId,
      p_palabra_clave: "ypf",
      p_categoria_id: catTransp,
      p_tarjeta_id: mcId,
    }),
  ]);
}
