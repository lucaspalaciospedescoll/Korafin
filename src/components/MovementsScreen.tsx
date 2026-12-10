import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Loader2,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { Card, Category, Transaction } from "../types";
import {
  formatCurrency,
  formatFullDate,
  formatShortDate,
} from "../utils/finance";

interface MovementsScreenProps {
  transactions: Transaction[];
  categories: Category[];
  cards: Card[];
  selectedTransaction: Transaction | null;
  onSelectTransaction: (tx: Transaction | null) => void;
  onUpdateCategory: (txId: string, newCategoryId: string) => Promise<void>;
  onDeleteTransaction: (tx: Transaction) => Promise<void>;
}

export const MovementsScreen: React.FC<MovementsScreenProps> = ({
  transactions,
  categories,
  cards,
  selectedTransaction,
  onSelectTransaction,
  onUpdateCategory,
  onDeleteTransaction,
}) => {
  const [filterType, setFilterType] = useState<"todos" | "gasto" | "ingreso">(
    "todos"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const cardMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...transactions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((tx) => {
        if (filterType !== "todos" && tx.type !== filterType) return false;
        if (!q) return true;
        const catName = categoryMap.get(tx.categoryId)?.name.toLowerCase() ?? "";
        return (
          tx.description.toLowerCase().includes(q) ||
          tx.merchant.toLowerCase().includes(q) ||
          tx.authorName.toLowerCase().includes(q) ||
          catName.includes(q)
        );
      });
  }, [transactions, filterType, searchQuery, categoryMap]);

  const totalFiltered = useMemo(() => {
    return filtered.reduce(
      (sum, tx) => (tx.type === "ingreso" ? sum + tx.amount : sum - tx.amount),
      0
    );
  }, [filtered]);

  const handleCategoryChange = async (txId: string, newCategoryId: string) => {
    setDetailError(null);
    setIsMutating(true);
    try {
      await onUpdateCategory(txId, newCategoryId);
    } catch (err: unknown) {
      setDetailError(
        err instanceof Error ? err.message : "No pudimos actualizar la categoría."
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleConfirmDelete = async (tx: Transaction) => {
    setDetailError(null);
    setIsMutating(true);
    try {
      await onDeleteTransaction(tx);
      onSelectTransaction(null);
    } catch (err: unknown) {
      setDetailError(
        err instanceof Error ? err.message : "No pudimos eliminar el movimiento."
      );
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
            Movimientos
          </h2>
          <p className="text-sm text-slate-500">
            Historial completo de gastos e ingresos del hogar.
          </p>
        </div>

        <p className="text-sm text-slate-600 font-mono-tabular">
          Balance filtrado:{" "}
          <span className="font-semibold text-slate-900">
            {formatCurrency(totalFiltered)}
          </span>
        </p>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl sm:w-72 shrink-0">
          {(
            [
              { id: "todos", label: "Todos" },
              { id: "gasto", label: "Gastos" },
              { id: "ingreso", label: "Ingresos" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterType(tab.id)}
              className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                filterType === tab.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por comercio, categoría o integrante..."
            aria-label="Buscar movimientos"
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 bg-white text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
          />
        </div>
      </div>

      {/* Historial List */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              No encontramos movimientos con este filtro
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Probá cambiar entre Ingresos/Gastos o registrá un movimiento nuevo.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((tx) => {
              const cat = categoryMap.get(tx.categoryId);
              const card = tx.cardId ? cardMap.get(tx.cardId) : null;
              const isIncome = tx.type === "ingreso";

              return (
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteId(null);
                      setDetailError(null);
                      onSelectTransaction(tx);
                    }}
                    className="w-full min-h-[64px] px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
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
                          {cat?.name ?? "Otros"} ·{" "}
                          {card ? `${card.bank} ••${card.last4}` : "Contado"} ·{" "}
                          {tx.authorName}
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

      {/* Detalle del movimiento */}
      {selectedTransaction && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => onSelectTransaction(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Detalle del movimiento"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto pb-safe bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-6 space-y-5"
          >
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto -mt-2 mb-2" />

            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-slate-500 uppercase tracking-wider font-medium">
                  Detalle del movimiento
                </p>
                <h3 className="text-lg font-semibold text-slate-900 mt-1 break-words">
                  {selectedTransaction.description}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onSelectTransaction(null)}
                aria-label="Cerrar detalle"
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{detailError}</span>
              </div>
            )}

            <div className="py-4 border-y border-slate-100 flex items-baseline justify-between">
              <span className="text-sm text-slate-500">
                {selectedTransaction.type === "ingreso"
                  ? "Ingreso recibido"
                  : "Gasto registrado"}
              </span>
              <span
                className={`text-2xl font-bold font-mono-tabular ${
                  selectedTransaction.type === "ingreso"
                    ? "text-[#0F766E]"
                    : "text-slate-900"
                }`}
              >
                {selectedTransaction.type === "ingreso" ? "+" : "-"}
                {formatCurrency(selectedTransaction.amount)}
              </span>
            </div>

            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Fecha</dt>
                <dd className="font-medium text-slate-900 mt-0.5">
                  {formatFullDate(selectedTransaction.date)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Cargado por</dt>
                <dd className="font-medium text-slate-900 mt-0.5">
                  {selectedTransaction.authorName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Medio de pago</dt>
                <dd className="font-medium text-slate-900 mt-0.5">
                  {selectedTransaction.cardId
                    ? (() => {
                        const c = cardMap.get(selectedTransaction.cardId);
                        return c ? `${c.bank} ${c.name} ••${c.last4}` : "Tarjeta";
                      })()
                    : "Contado / Débito"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Cuotas</dt>
                <dd className="font-medium text-slate-900 mt-0.5 font-mono-tabular">
                  {selectedTransaction.installments > 1
                    ? `${selectedTransaction.installments} × ${formatCurrency(
                        selectedTransaction.amount /
                          selectedTransaction.installments
                      )}`
                    : "1 pago"}
                </dd>
              </div>
            </dl>

            <div>
              <label
                htmlFor="detail-category"
                className="block text-xs font-medium text-slate-500 mb-1.5"
              >
                Categoría (al cambiarla, KORAFIN aprende este hábito para &ldquo;
                {selectedTransaction.merchant || selectedTransaction.description}&rdquo;)
              </label>
              <select
                id="detail-category"
                value={selectedTransaction.categoryId}
                disabled={isMutating}
                onChange={(e) =>
                  void handleCategoryChange(selectedTransaction.id, e.target.value)
                }
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-base sm:text-sm text-slate-900 disabled:opacity-60 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              >
                {categories
                  .filter(
                    (c) =>
                      c.type === "ambos" || c.type === selectedTransaction.type
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="pt-2 flex items-center justify-between gap-3">
              {confirmDeleteId === selectedTransaction.id ? (
                <div className="flex items-center gap-2 w-full">
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => void handleConfirmDelete(selectedTransaction)}
                    className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isMutating && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Confirmar eliminación</span>
                  </button>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setConfirmDeleteId(null)}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setConfirmDeleteId(selectedTransaction.id)}
                    className="min-h-[44px] px-4 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Eliminar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTransaction(null)}
                    className="min-h-[44px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium cursor-pointer"
                  >
                    Listo
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
