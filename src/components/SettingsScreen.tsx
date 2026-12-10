import React, { useState } from "react";
import {
  AlertCircle,
  Check,
  Database,
  Loader2,
  LogOut,
  MailPlus,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  User,
  Users,
} from "lucide-react";
import type {
  Category,
  HouseholdInvitation,
  LearnedHabit,
  UserProfile,
} from "../types";
import { PWAInstallButton } from "./PWAInstallButton";

interface SettingsScreenProps {
  profile: UserProfile;
  categories: Category[];
  learnedHabits: LearnedHabit[];
  outgoingInvitations: HouseholdInvitation[];
  incomingInvitations: HouseholdInvitation[];
  hasTransactions: boolean;
  onUpdateProfile: (params: {
    nombre: string;
    hogarNombre: string;
    nextPaydayDay: number;
    monthlyIncomeGoal: number;
  }) => Promise<void>;
  onInvitePartner: (email: string) => Promise<void>;
  onRevokeInvitation: (invitationId: string) => Promise<void>;
  onAcceptInvitation: (invitationId: string) => Promise<void>;
  onAddCategory: (name: string, type: "gasto" | "ingreso") => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
  onDeleteHabit: (id: string) => Promise<void>;
  onLoadSampleData: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  profile,
  categories,
  learnedHabits,
  outgoingInvitations,
  incomingInvitations,
  hasTransactions,
  onUpdateProfile,
  onInvitePartner,
  onRevokeInvitation,
  onAcceptInvitation,
  onAddCategory,
  onDeleteCategory,
  onDeleteHabit,
  onLoadSampleData,
  onLogout,
}) => {
  const [name, setName] = useState(profile.name);
  const [hogarNombre, setHogarNombre] = useState(profile.hogarNombre);
  const [paydayDay, setPaydayDay] = useState(String(profile.nextPaydayDay));
  const [incomeGoal, setIncomeGoal] = useState(String(profile.monthlyIncomeGoal));

  const [inviteEmail, setInviteEmail] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryType, setNewCategoryType] = useState<"gasto" | "ingreso">(
    "gasto"
  );

  const [isBusy, setIsBusy] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  const notifySaved = (msg: string) => {
    setErrorBanner(null);
    setSavedBanner(msg);
    window.setTimeout(() => setSavedBanner(null), 3000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);

    const cleanName = name.trim();
    const cleanHogar = hogarNombre.trim();
    const day = Number(paydayDay);
    const goal = Number(incomeGoal);

    if (cleanName.length < 2 || cleanName.length > 80) {
      setErrorBanner("Ingresá un nombre válido (entre 2 y 80 caracteres).");
      return;
    }
    if (cleanHogar.length < 2 || cleanHogar.length > 80) {
      setErrorBanner("Ingresá un nombre para el hogar (entre 2 y 80 caracteres).");
      return;
    }
    if (!Number.isInteger(day) || day < 1 || day > 28) {
      setErrorBanner("El día de próximo sueldo debe ser un número entero entre 1 y 28.");
      return;
    }
    if (!Number.isFinite(goal) || goal < 0 || goal > 999999999) {
      setErrorBanner("El sueldo esperado debe ser un monto válido mayor o igual a cero.");
      return;
    }

    setIsBusy(true);
    try {
      await onUpdateProfile({
        nombre: cleanName,
        hogarNombre: cleanHogar,
        nextPaydayDay: day,
        monthlyIncomeGoal: Math.round(goal * 100) / 100,
      });
      notifySaved("Perfil y configuración de sueldo actualizados.");
    } catch (err: unknown) {
      setErrorBanner(
        err instanceof Error ? err.message : "No se pudieron guardar los cambios."
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    const clean = inviteEmail.trim().toLowerCase();
    if (!clean || clean.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setErrorBanner("Ingresá un correo válido para invitar a tu pareja.");
      return;
    }
    if (clean === profile.email.toLowerCase()) {
      setErrorBanner("No podés enviarte una invitación a tu propio correo.");
      return;
    }
    if (outgoingInvitations.some((inv) => inv.emailInvitado.toLowerCase() === clean)) {
      setErrorBanner("Ya existe una invitación pendiente para ese correo.");
      return;
    }

    setIsBusy(true);
    try {
      await onInvitePartner(clean);
      setInviteEmail("");
      notifySaved(`Invitación enviada a ${clean}.`);
    } catch (err: unknown) {
      setErrorBanner(
        err instanceof Error ? err.message : "No se pudo enviar la invitación."
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    const clean = newCategoryName.trim();
    if (clean.length < 2 || clean.length > 50) {
      setErrorBanner("El nombre de la categoría debe tener entre 2 y 50 caracteres.");
      return;
    }
    if (
      categories.some(
        (c) =>
          c.name.toLowerCase() === clean.toLowerCase() &&
          (c.type === "ambos" || c.type === newCategoryType)
      )
    ) {
      setErrorBanner("Ya existe una categoría con ese nombre.");
      return;
    }

    setIsBusy(true);
    try {
      await onAddCategory(clean, newCategoryType);
      setNewCategoryName("");
      notifySaved("Categoría agregada.");
    } catch (err: unknown) {
      setErrorBanner(
        err instanceof Error ? err.message : "No se pudo crear la categoría."
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
          Configuración
        </h2>
        <p className="text-sm text-slate-500">
          Administrá categorías, perfil financiero y cuenta compartida en pareja.
        </p>
      </div>

      {savedBanner && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#0F766E]/30 bg-[#0F766E]/10 px-4 py-3 text-sm font-medium text-[#0F766E]">
          <Check className="w-4 h-4 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* Invitaciones entrantes para unirse al hogar de la pareja */}
      {incomingInvitations.length > 0 && (
        <section className="bg-white border border-[#0F766E]/40 rounded-2xl p-5 space-y-3">
          <h3 className="text-base font-semibold text-slate-900">
            Tenés una invitación para compartir hogar
          </h3>
          <p className="text-xs text-slate-600">
            Al aceptar, pasarás a compartir los mismos movimientos, tarjetas y cuotas con tu pareja.
          </p>
          <div className="space-y-2">
            {incomingInvitations.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100"
              >
                <span className="text-sm text-slate-700">
                  Invitación enviada el {inv.createdAt}
                </span>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onAcceptInvitation(inv.id)}
                  className="min-h-[44px] px-4 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-sm font-medium cursor-pointer"
                >
                  Aceptar invitación
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Perfil y Cuenta compartida */}
        <div className="lg:col-span-6 space-y-6">
          <form
            onSubmit={handleSaveProfile}
            className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
              <User className="w-4 h-4 text-[#0F766E]" />
              <h3>Perfil y sueldo</h3>
            </div>

            <div className="space-y-3.5">
              <div>
                <label htmlFor="cfg-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Tu nombre
                </label>
                <input
                  id="cfg-name"
                  type="text"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <div>
                <label htmlFor="cfg-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Email (Supabase Auth)
                </label>
                <input
                  id="cfg-email"
                  type="email"
                  value={profile.email}
                  disabled
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-base sm:text-sm text-slate-500"
                />
              </div>

              <div>
                <label htmlFor="cfg-hogar" className="block text-xs font-medium text-slate-700 mb-1">
                  Nombre del hogar
                </label>
                <input
                  id="cfg-hogar"
                  type="text"
                  maxLength={80}
                  value={hogarNombre}
                  onChange={(e) => setHogarNombre(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cfg-payday" className="block text-xs font-medium text-slate-700 mb-1">
                    Día próximo sueldo
                  </label>
                  <input
                    id="cfg-payday"
                    type="number"
                    min="1"
                    max="28"
                    step="1"
                    value={paydayDay}
                    onChange={(e) => setPaydayDay(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base sm:text-sm font-mono-tabular focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-income" className="block text-xs font-medium text-slate-700 mb-1">
                    Sueldo esperado ($)
                  </label>
                  <input
                    id="cfg-income"
                    type="number"
                    min="0"
                    step="any"
                    value={incomeGoal}
                    onChange={(e) => setIncomeGoal(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base sm:text-sm font-mono-tabular focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="w-full min-h-[44px] rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Guardar cambios</span>
            </button>
          </form>

          {/* Cuenta compartida (máximo 2 miembros) */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
                <Users className="w-4 h-4 text-[#0F766E]" />
                <h3>Cuenta compartida</h3>
              </div>
              <span className="text-xs text-slate-500 font-mono-tabular">
                {profile.members.length}/2 miembros
              </span>
            </div>

            <ul className="divide-y divide-slate-100">
              {profile.members.map((m) => (
                <li key={m.usuarioId} className="py-2.5 flex items-center justify-between text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">{m.nombre}</p>
                    <p className="text-xs text-slate-500 truncate">{m.email}</p>
                  </div>
                  <span className="text-xs text-slate-500 capitalize shrink-0">
                    {m.rol}
                  </span>
                </li>
              ))}
            </ul>

            {profile.members.length < 2 && profile.role === "admin" && (
              <form onSubmit={handleSendInvite} className="pt-3 border-t border-slate-100 space-y-2.5">
                <label htmlFor="cfg-invite-email" className="block text-xs font-medium text-slate-700">
                  Invitar a tu pareja por email
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="cfg-invite-email"
                    type="email"
                    maxLength={120}
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="pareja@correo.com"
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-200 text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
                  />
                  <button
                    type="submit"
                    disabled={isBusy}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <MailPlus className="w-4 h-4" />
                    <span>Invitar</span>
                  </button>
                </div>
                <p className="text-xs text-slate-400">
                  Cuando tu pareja cree su cuenta o inicie sesión con ese email, verá la invitación acá para unirse.
                </p>
              </form>
            )}

            {outgoingInvitations.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-xs font-medium text-slate-600">Invitaciones pendientes</p>
                {outgoingInvitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-2 text-xs text-slate-600"
                  >
                    <span className="truncate">{inv.emailInvitado}</span>
                    {profile.role === "admin" && (
                      <button
                        type="button"
                        onClick={() => void onRevokeInvitation(inv.id)}
                        className="min-h-[44px] px-2 text-red-600 hover:underline shrink-0 cursor-pointer"
                      >
                        Revocar
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Install PWA Card */}
          <PWAInstallButton variant="card" />

          {/* Optional sample data & Logout */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row gap-3">
            {!hasTransactions && (
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  setIsBusy(true);
                  setErrorBanner(null);
                  try {
                    await onLoadSampleData();
                    notifySaved("Datos de ejemplo cargados en tu hogar.");
                  } catch (err: unknown) {
                    setErrorBanner(
                      err instanceof Error
                        ? err.message
                        : "Error al cargar los datos de ejemplo."
                    );
                  } finally {
                    setIsBusy(false);
                  }
                }}
                className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Database className="w-4 h-4" />
                <span>Cargar datos de ejemplo</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void onLogout()}
              className="flex-1 min-h-[44px] px-4 rounded-xl border border-red-200 hover:bg-red-50 text-sm font-medium text-red-600 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>

        {/* Categorías y Aprendizaje de Hábitos */}
        <div className="lg:col-span-6 space-y-6">
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
              <Tag className="w-4 h-4 text-[#0F766E]" />
              <h3>Categorías</h3>
            </div>

            <form onSubmit={handleCreateCategory} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={50}
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Nueva categoría..."
                aria-label="Nombre de nueva categoría"
                className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-200 text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
              />
              <div className="flex gap-2">
                <select
                  value={newCategoryType}
                  onChange={(e) =>
                    setNewCategoryType(e.target.value as "gasto" | "ingreso")
                  }
                  aria-label="Tipo de categoría"
                  className="flex-1 sm:flex-none min-h-[44px] px-2.5 rounded-xl border border-slate-200 bg-white text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
                >
                  <option value="gasto">Gasto</option>
                  <option value="ingreso">Ingreso</option>
                </select>
                <button
                  type="submit"
                  disabled={isBusy}
                  aria-label="Agregar categoría"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </form>

            <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {categories.map((cat) => (
                <li
                  key={cat.id}
                  className="py-1.5 flex items-center justify-between gap-2 text-sm"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-900">{cat.name}</span>
                    <span className="text-xs text-slate-400 ml-2 capitalize">
                      · {cat.type}
                    </span>
                  </div>
                  {!cat.isSystem && (
                    <button
                      type="button"
                      onClick={() => void onDeleteCategory(cat.id)}
                      aria-label={`Eliminar categoría ${cat.name}`}
                      className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
              <Sparkles className="w-4 h-4 text-[#0F766E]" />
              <h3>Hábitos aprendidos de consumo</h3>
            </div>
            <p className="text-xs text-slate-500">
              KORAFIN recuerda qué categoría eligen para cada comercio o palabra clave cuando registran por voz.
            </p>

            {learnedHabits.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                Todavía no se registraron reglas personalizadas.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {learnedHabits.map((habit) => (
                  <li
                    key={habit.id}
                    className="py-1.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        &ldquo;{habit.keyword}&rdquo;
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {categoryMap.get(habit.categoryId) ?? "Otros"} · Aplicado{" "}
                        {habit.timesApplied}{" "}
                        {habit.timesApplied === 1 ? "vez" : "veces"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteHabit(habit.id)}
                      aria-label={`Olvidar hábito ${habit.keyword}`}
                      className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
