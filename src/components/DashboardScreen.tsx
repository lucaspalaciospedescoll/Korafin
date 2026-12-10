import React from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  CreditCard,
  Database,
  Layers,
  Loader2,
  Mic,
  Wallet,
} from "lucide-react";
import type {
  Card,
  Category,
  ScreenId,
  Transaction,
  UserProfile,
} from "../types";
import {
  calculateDashboardMetrics,
  formatCurrency,
  formatShortDate,
} from "../utils/finance";

interface DashboardScreenProps {
  profile: UserProfile;
  transactions: Transaction[];
  cards: Card[];
  categories: Category[];
  isLoading: boolean;
  isSeedingSample?: boolean;
  onLoadSampleData?: () => void;
  onNavigate: (screen: ScreenId) => void;
  onSelectTransaction: (tx: Transaction) => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  profile,
  transactions,
  cards,
  categories,
  isLoading,
  isSeedingSample = false,
  onLoadSampleData,
  onNavigate,
  onSelectTransaction,
}) => {
  if (isLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Cargando panel">
        <div className="h-44 rounded-2xl bg-slate-200/70 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="h-28 rounded-2xl bg-slate-200/70 animate-pulse" />
          <div className="h-28 rounded-2xl bg-slate-200/70 animate-pulse" />
          <div className="h-28 rounded-2xl bg-slate-200/70 animate-pulse" />
        </div>
        <div className="h-64 rounded-2xl bg-slate-200/70 animate-pulse" />
      </div>
    );
  }

  const metrics = calculateDashboardMetrics(profile, transactions, cards);
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
  const cardMap = new Map(cards.map((c) => [c.id, c]));

  const recentTransactions = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  const maxProjection = Math.max(
    ...metrics.monthlyProjections.map((m) => m.total),
    1
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
            Resumen del hogar
          </h2>
          <p className="text-sm text-slate-500">
            {profile.sharedAccountActive && profile.partnerName
              ? `${profile.name.split(" ")[0]} y ${profile.partnerName.split(" ")[0]}`
              : profile.hogarNombre}{" "}
            · Ciclo actual hasta el {formatShortDate(metrics.payday.date)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("voz")}
          className="hidden sm:inline-flex min-h-[44px] px-4 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-sm font-medium items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Mic className="w-4 h-4" />
          <span>Registrar por voz</span>
        </button>
      </div>

      {/* Primary Anchor: Dinero disponible hasta próximo sueldo */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
              <Wallet className="w-4 h-4 text-[#0F766E]" />
              <span>Dinero disponible hasta próximo sueldo</span>
            </div>
            <p
              className={`mt-2 text-3xl sm:text-4xl font-bold tracking-tight font-mono-tabular ${
                metrics.availableUntilPayday < 0
                  ? "text-red-600"
                  : "text-slate-900"
              }`}
            >
              {formatCurrency(metrics.availableUntilPayday)}
            </p>
            <p className="mt-2 text-xs sm:text-sm text-slate-500">
              Ingresos ({formatCurrency(metrics.periodIncome)}) − Contado (
              {formatCurrency(metrics.periodCashDebitSpent)}) − Tarjetas antes del cobro (
              {formatCurrency(metrics.upcomingCardDueBeforePayday)})
            </p>
          </div>

          <div className="sm:text-right shrink-0">
            <p className="text-xs text-slate-500">Faltan</p>
            <p className="text-lg font-semibold text-slate-900 font-mono-tabular">
              {metrics.payday.daysLeft}{" "}
              {metrics.payday.daysLeft === 1 ? "día" : "días"}
            </p>
          </div>
        </div>
      </section>

      {/* 3 Secondary Key Metrics */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between text-slate-500 mb-3">
            <span className="text-sm font-medium">Próximo sueldo</span>
            <CalendarClock className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-semibold text-slate-900 font-mono-tabular">
            {formatCurrency(profile.monthlyIncomeGoal)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            {formatShortDate(metrics.payday.date)} · En {metrics.payday.daysLeft}{" "}
            {metrics.payday.daysLeft === 1 ? "día" : "días"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("tarjetas")}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-2xl p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500 mb-3">
            <span className="text-sm font-medium">Próximo vencimiento</span>
            <CreditCard className="w-4 h-4 text-slate-400" />
          </div>
          {metrics.nextDueCard ? (
            <>
              <p className="text-2xl font-semibold text-slate-900 font-mono-tabular">
                {formatCurrency(metrics.nextDueCard.nextDueAmount)}
              </p>
              <p className="text-xs text-slate-500 mt-1.5 truncate">
                {metrics.nextDueCard.card.bank} {metrics.nextDueCard.card.network} · Vence{" "}
                {formatShortDate(metrics.nextDueCard.nextDueDate)}
              </p>
            </>
          ) : (
            <>
              <p className="text-lg font-medium text-slate-700">Sin tarjetas</p>
              <p className="text-xs text-slate-500 mt-1.5">
                Agregá una tarjeta para proyectar
              </p>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate("tarjetas")}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-2xl p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500 mb-3">
            <span className="text-sm font-medium">Total comprometido en cuotas</span>
            <Layers className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-semibold text-slate-900 font-mono-tabular">
            {formatCurrency(metrics.totalCommittedInInstallments)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            {metrics.cardSummaries.reduce((s, c) => s + c.activeInstallmentsCount, 0)} compras activas en cuotas
          </p>
        </button>
      </section>

      {/* Two-column lower section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              Últimos movimientos
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("movimientos")}
              className="min-h-[36px] px-2 text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Ver todos</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-800">
                Tu hogar está limpio y listo para empezar
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                Registrá tu primer sueldo o gasto por voz, o cargá datos de ejemplo para probar el cálculo de cuotas y tarjetas.
              </p>
              <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate("voz")}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  <span>Registrar por voz</span>
                </button>
                {onLoadSampleData && (
                  <button
                    type="button"
                    disabled={isSeedingSample}
                    onClick={onLoadSampleData}
                    className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isSeedingSample ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Database className="w-4 h-4" />
                    )}
                    <span>Cargar datos de ejemplo</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentTransactions.map((tx) => {
                const catName = categoryMap.get(tx.categoryId) ?? "Otros";
                const card = tx.cardId ? cardMap.get(tx.cardId) : null;
                const isIncome = tx.type === "ingreso";

                return (
                  <li key={tx.id}>
                    <button
                      type="button"
                      onClick={() => onSelectTransaction(tx)}
                      className="w-full min-h-[60px] px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isIncome
                              ? "bg-[#0F766E]/10 text-[#0F766E]"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {isIncome ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {tx.description}
                          </p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {catName} · {card ? `${card.bank} ••${card.last4}` : "Contado"} · {tx.authorName}
                            {tx.installments > 1 ? ` · ${tx.installments} cuotas` : ""}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <p
                          className={`text-sm font-semibold font-mono-tabular ${
                            isIncome ? "text-[#0F766E]" : "text-slate-900"
                          }`}
                        >
                          {isIncome ? "+" : "-"}
                          {formatCurrency(tx.amount)}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {formatShortDate(tx.date)}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Cálculo de cuotas futuras
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Compromiso mensual proyectado según el cierre de cada tarjeta.
            </p>

            <div className="mt-5 space-y-3.5">
              {metrics.monthlyProjections.map((month) => {
                const widthPercent =
                  month.total > 0
                    ? Math.max(8, Math.round((month.total / maxProjection) * 100))
                    : 0;
                return (
                  <div key={month.monthKey} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">
                        {month.label}
                      </span>
                      <span className="font-mono-tabular text-slate-900 font-medium">
                        {formatCurrency(month.total)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0F766E] transition-all duration-300"
                        style={{ width: `${widthPercent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate("tarjetas")}
            className="mt-6 w-full min-h-[44px] rounded-xl border border-slate-200 hover:bg-slate-50 text-sm font-medium text-slate-700 transition-colors cursor-pointer"
          >
            Ver detalle por tarjeta
          </button>
        </section>
      </div>
    </div>
  );
};
