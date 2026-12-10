import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Loader2, LogOut, RefreshCw } from "lucide-react";
import { AuthScreen } from "./components/AuthScreen";
import { CardsScreen } from "./components/CardsScreen";
import { DashboardScreen } from "./components/DashboardScreen";
import { LayoutShell } from "./components/LayoutShell";
import { MovementsScreen } from "./components/MovementsScreen";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { SettingsScreen } from "./components/SettingsScreen";
import { VoiceScreen } from "./components/VoiceScreen";
import { getSupabaseClient, initSupabaseClient } from "./lib/supabase";
import {
  acceptInvitationInDb,
  createCardInDb,
  createCategoryInDb,
  createPartnerInvitationInDb,
  createTransactionInDb,
  deleteHabitInDb,
  fetchWorkspaceSnapshot,
  revokeInvitationInDb,
  seedSampleDataInDb,
  softDeleteCardInDb,
  softDeleteCategoryInDb,
  softDeleteTransactionInDb,
  updateProfileAndHouseholdInDb,
  updateTransactionCategoryInDb,
} from "./services/korafinDb";
import type {
  Card,
  ScreenId,
  Transaction,
  WorkspaceSnapshot,
} from "./types";

const OFFLINE_SNAPSHOT_PREFIX = "korafin_offline_snapshot_";

function readOfflineSnapshot(userId: string): WorkspaceSnapshot | null {
  try {
    const raw = window.localStorage.getItem(`${OFFLINE_SNAPSHOT_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspaceSnapshot;
    if (parsed && parsed.profile && Array.isArray(parsed.transactions)) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writeOfflineSnapshot(userId: string, data: WorkspaceSnapshot): void {
  try {
    window.localStorage.setItem(
      `${OFFLINE_SNAPSHOT_PREFIX}${userId}`,
      JSON.stringify(data)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function clearOfflineSnapshots(): void {
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(OFFLINE_SNAPSHOT_PREFIX)) {
        keysToDelete.push(key);
      }
    }
    keysToDelete.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const [sessionUser, setSessionUser] = useState<{
    id: string;
    email: string;
  } | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [isWorkspaceLoading, setIsWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [isSeedingSample, setIsSeedingSample] = useState(false);

  const [activeScreen, setActiveScreen] = useState<ScreenId>("dashboard");
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  const refreshWorkspace = useCallback(
    async (userId: string, userEmail: string) => {
      setIsWorkspaceLoading(true);
      setWorkspaceError(null);
      try {
        const data = await fetchWorkspaceSnapshot(userId, userEmail);
        setSnapshot(data);
        writeOfflineSnapshot(userId, data);
      } catch (err: unknown) {
        const cached = readOfflineSnapshot(userId);
        if (cached && typeof navigator !== "undefined" && !navigator.onLine) {
          setSnapshot(cached);
          setWorkspaceError(null);
        } else {
          setWorkspaceError(
            err instanceof Error
              ? err.message
              : "No pudimos cargar los datos del hogar desde Supabase."
          );
        }
      } finally {
        setIsWorkspaceLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let isMounted = true;
    let unsubscribe: (() => void) | undefined;

    void (async () => {
      const client = await initSupabaseClient();
      if (!isMounted) return;

      if (!client) {
        setAuthReady(true);
        return;
      }

      const { data } = await client.auth.getSession();
      if (!isMounted) return;

      const user = data.session?.user;
      if (user) {
        setSessionUser({ id: user.id, email: user.email ?? "" });
        void refreshWorkspace(user.id, user.email ?? "");
      } else {
        setSessionUser(null);
        setSnapshot(null);
      }
      setAuthReady(true);

      const { data: subscription } = client.auth.onAuthStateChange(
        (event, session) => {
          if (event === "INITIAL_SESSION") return;
          const nextUser = session?.user;
          if (nextUser) {
            setSessionUser({ id: nextUser.id, email: nextUser.email ?? "" });
            void refreshWorkspace(nextUser.id, nextUser.email ?? "");
          } else {
            setSessionUser(null);
            setSnapshot(null);
            setSelectedTxId(null);
          }
        }
      );

      unsubscribe = () => subscription.subscription.unsubscribe();
    })();

    return () => {
      isMounted = false;
      unsubscribe?.();
    };
  }, [refreshWorkspace]);

  const reloadCurrentUser = async () => {
    if (!sessionUser) return;
    await refreshWorkspace(sessionUser.id, sessionUser.email);
  };

  const handleSaveTransaction = async (
    txData: Omit<Transaction, "id">,
    learnHabit?: { keyword: string; categoryId: string; cardId: string | null }
  ) => {
    if (!snapshot || !sessionUser) return;
    await createTransactionInDb({
      hogarId: snapshot.profile.hogarId,
      userId: sessionUser.id,
      tx: txData,
      learnHabit,
    });
    await reloadCurrentUser();
  };

  const handleUpdateTransactionCategory = async (
    txId: string,
    newCategoryId: string
  ) => {
    if (!snapshot) return;
    const target = snapshot.transactions.find((t) => t.id === txId);
    await updateTransactionCategoryInDb({
      hogarId: snapshot.profile.hogarId,
      txId,
      newCategoryId,
      keyword: target?.merchant || target?.description || "",
      cardId: target?.cardId ?? null,
    });
    await reloadCurrentUser();
  };

  const handleDeleteTransaction = async (tx: Transaction) => {
    await softDeleteTransactionInDb(tx.id, tx.compraCuotaId);
    await reloadCurrentUser();
  };

  const handleAddCard = async (cardData: Omit<Card, "id">) => {
    if (!snapshot) return;
    await createCardInDb(snapshot.profile.hogarId, cardData);
    await reloadCurrentUser();
  };

  const handleDeleteCard = async (cardId: string) => {
    await softDeleteCardInDb(cardId);
    await reloadCurrentUser();
  };

  const handleAddCategory = async (
    name: string,
    type: "gasto" | "ingreso"
  ) => {
    if (!snapshot) return;
    await createCategoryInDb(snapshot.profile.hogarId, name, type);
    await reloadCurrentUser();
  };

  const handleDeleteCategory = async (id: string) => {
    if (!snapshot) return;
    const fallbackId =
      snapshot.categories.find((c) => c.isSystem)?.id ??
      snapshot.categories.find((c) => c.id !== id)?.id;
    if (!fallbackId) return;
    await softDeleteCategoryInDb(id, fallbackId);
    await reloadCurrentUser();
  };

  const handleDeleteHabit = async (id: string) => {
    await deleteHabitInDb(id);
    await reloadCurrentUser();
  };

  const handleLoadSampleData = async () => {
    if (!snapshot || !sessionUser) return;
    setIsSeedingSample(true);
    try {
      await seedSampleDataInDb({
        hogarId: snapshot.profile.hogarId,
        userId: sessionUser.id,
        userName: snapshot.profile.name,
        categories: snapshot.categories,
      });
      await reloadCurrentUser();
    } finally {
      setIsSeedingSample(false);
    }
  };

  const handleLogout = async () => {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut();
    }
    clearOfflineSnapshots();
    setSessionUser(null);
    setSnapshot(null);
    setSelectedTxId(null);
    setActiveScreen("dashboard");
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-[#0F766E]" />
          <span>Cargando KORAFIN...</span>
        </div>
      </div>
    );
  }

  if (!sessionUser) {
    return (
      <>
        <AuthScreen
          onAuthenticated={() => {
            setActiveScreen("dashboard");
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (workspaceError && !snapshot) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-start gap-2.5 text-red-700">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                No pudimos cargar tu hogar
              </h2>
              <p className="text-sm text-slate-600 mt-1">{workspaceError}</p>
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => void reloadCurrentUser()}
              className="flex-1 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reintentar</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm text-slate-700 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-[#0F766E]" />
          <span>Cargando tus datos desde Supabase...</span>
        </div>
      </div>
    );
  }

  const activeMemberFirstName = snapshot.profile.name.split(" ")[0] || "Usuario";
  const selectedTransaction =
    snapshot.transactions.find((t) => t.id === selectedTxId) ?? null;

  return (
    <LayoutShell
      activeScreen={activeScreen}
      onNavigate={(screen) => {
        setSelectedTxId(null);
        setActiveScreen(screen);
      }}
      profile={snapshot.profile}
    >
      {activeScreen === "dashboard" && (
        <DashboardScreen
          profile={snapshot.profile}
          transactions={snapshot.transactions}
          cards={snapshot.cards}
          categories={snapshot.categories}
          isLoading={isWorkspaceLoading}
          isSeedingSample={isSeedingSample}
          onLoadSampleData={() => void handleLoadSampleData()}
          onNavigate={setActiveScreen}
          onSelectTransaction={(tx) => {
            setSelectedTxId(tx.id);
            setActiveScreen("movimientos");
          }}
        />
      )}

      {activeScreen === "voz" && (
        <VoiceScreen
          categories={snapshot.categories}
          cards={snapshot.cards}
          learnedHabits={snapshot.learnedHabits}
          activeMember={activeMemberFirstName}
          onSaveTransaction={handleSaveTransaction}
          onDone={() => setActiveScreen("dashboard")}
        />
      )}

      {activeScreen === "movimientos" && (
        <MovementsScreen
          transactions={snapshot.transactions}
          categories={snapshot.categories}
          cards={snapshot.cards}
          selectedTransaction={selectedTransaction}
          onSelectTransaction={(tx) => setSelectedTxId(tx?.id ?? null)}
          onUpdateCategory={handleUpdateTransactionCategory}
          onDeleteTransaction={handleDeleteTransaction}
        />
      )}

      {activeScreen === "tarjetas" && (
        <CardsScreen
          cards={snapshot.cards}
          transactions={snapshot.transactions}
          categories={snapshot.categories}
          profile={snapshot.profile}
          activeMember={activeMemberFirstName}
          onAddCard={handleAddCard}
          onDeleteCard={handleDeleteCard}
          onAddInstallmentPurchase={(tx) => handleSaveTransaction(tx)}
        />
      )}

      {activeScreen === "configuracion" && (
        <SettingsScreen
          profile={snapshot.profile}
          categories={snapshot.categories}
          learnedHabits={snapshot.learnedHabits}
          outgoingInvitations={snapshot.outgoingInvitations}
          incomingInvitations={snapshot.incomingInvitations}
          hasTransactions={snapshot.transactions.length > 0}
          onUpdateProfile={async (params) => {
            await updateProfileAndHouseholdInDb({
              userId: sessionUser.id,
              hogarId: snapshot.profile.hogarId,
              ...params,
            });
            await reloadCurrentUser();
          }}
          onInvitePartner={async (email) => {
            await createPartnerInvitationInDb({
              hogarId: snapshot.profile.hogarId,
              userId: sessionUser.id,
              partnerEmail: email,
            });
            await reloadCurrentUser();
          }}
          onRevokeInvitation={async (id) => {
            await revokeInvitationInDb(id);
            await reloadCurrentUser();
          }}
          onAcceptInvitation={async (id) => {
            await acceptInvitationInDb(id);
            await reloadCurrentUser();
          }}
          onAddCategory={handleAddCategory}
          onDeleteCategory={handleDeleteCategory}
          onDeleteHabit={handleDeleteHabit}
          onLoadSampleData={handleLoadSampleData}
          onLogout={handleLogout}
        />
      )}
      <OfflineIndicator />
    </LayoutShell>
  );
}
