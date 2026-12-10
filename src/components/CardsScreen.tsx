import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CreditCard as CreditCardIcon,
  Layers,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { Card, Category, Transaction, UserProfile } from "../types";
import {
  formatCurrency,
  formatShortDate,
  generateInstallmentSchedule,
  getCardSummaries,
  toIsoDate,
} from "../utils/finance";

interface CardsScreenProps {
  cards: Card[];
  transactions: Transaction[];
  categories: Category[];
  profile: UserProfile;
  activeMember: string;
  onAddCard: (card: Omit<Card, "id">) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
  onAddInstallmentPurchase: (tx: Omit<Transaction, "id">) => Promise<void>;
}

export const CardsScreen: React.FC<CardsScreenProps> = ({
  cards,
  transactions,
  categories,
  profile,
  activeMember,
  onAddCard,
  onDeleteCard,
  onAddInstallmentPurchase,
}) => {
  const defaultPurchaseCategoryId =
    categories.find((c) => c.name.toLowerCase().includes("compras"))?.id ??
    categories.find((c) => c.type !== "ingreso")?.id ??
    categories[0]?.id ??
    "";

  const [showNewCardModal, setShowNewCardModal] = useState(false);
  const [installmentCardId, setInstallmentCardId] = useState<string | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [screenError, setScreenError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [bank, setBank] = useState("");
  const [cardName, setCardName] = useState("");
  const [network, setNetwork] = useState<"Visa" | "Mastercard" | "Amex">("Visa");
  const [last4, setLast4] = useState("");
  const [closingDay, setClosingDay] = useState("18");
  const [dueDay, setDueDay] = useState("26");
  const [ownerName, setOwnerName] = useState(
    profile.name.split(" ")[0] || "Titular"
  );

  const [purchaseDesc, setPurchaseDesc] = useState("");
  const [purchaseMerchant, setPurchaseMerchant] = useState("");
  const [purchaseAmount, setPurchaseAmount] = useState("");
  const [purchaseInstallments, setPurchaseInstallments] = useState("6");
  const [purchaseCategory, setPurchaseCategory] = useState(
    defaultPurchaseCategoryId
  );
  const [purchaseDate, setPurchaseDate] = useState(toIsoDate(new Date()));

  const schedule = useMemo(
    () => generateInstallmentSchedule(transactions, cards),
    [transactions, cards]
  );

  const cardSummaries = useMemo(
    () => getCardSummaries(cards, schedule),
    [cards, schedule]
  );

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setCardError(null);

    const cleanBank = bank.trim();
    const cleanName = cardName.trim();
    if (!cleanBank || !cleanName) {
      setCardError("Ingresá el banco y el nombre de la tarjeta.");
      return;
    }
    if (cleanBank.length > 60 || cleanName.length > 60) {
      setCardError("El banco y el nombre de la tarjeta no pueden superar los 60 caracteres.");
      return;
    }

    if (!/^\d{4}$/.test(last4.trim())) {
      setCardError("Ingresá los últimos 4 dígitos numéricos de la tarjeta.");
      return;
    }

    const cDay = Number(closingDay);
    const dDay = Number(dueDay);
    if (
      !Number.isInteger(cDay) ||
      !Number.isInteger(dDay) ||
      cDay < 1 ||
      cDay > 31 ||
      dDay < 1 ||
      dDay > 31
    ) {
      setCardError("Las fechas de cierre y vencimiento deben ser números enteros entre 1 y 31.");
      return;
    }

    setIsSubmitting(true);
    try {
      await onAddCard({
        bank: cleanBank,
        name: cleanName,
        network,
        last4: last4.trim(),
        closingDay: cDay,
        dueDay: dDay,
        ownerName,
      });

      setBank("");
      setCardName("");
      setLast4("");
      setShowNewCardModal(false);
    } catch (err: unknown) {
      setCardError(
        err instanceof Error ? err.message : "No se pudo guardar la tarjeta."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteCardClick = async (cardId: string) => {
    setScreenError(null);
    try {
      await onDeleteCard(cardId);
    } catch (err: unknown) {
      setScreenError(
        err instanceof Error ? err.message : "No se pudo eliminar la tarjeta."
      );
    }
  };

  const handleCreateInstallmentPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setPurchaseError(null);

    if (!installmentCardId) return;
    const total = Number(purchaseAmount);
    const cuotas = Number(purchaseInstallments);
    const cleanDesc = purchaseDesc.trim();
    const cleanMerchant = purchaseMerchant.trim().slice(0, 80);

    if (!cleanDesc || cleanDesc.length > 160) {
      setPurchaseError("Ingresá una descripción válida (entre 1 y 160 caracteres).");
      return;
    }
    if (!Number.isFinite(total) || total <= 0 || total > 999999999) {
      setPurchaseError("Ingresá un monto total válido mayor a cero (hasta $999.999.999).");
      return;
    }
    if (!Number.isInteger(cuotas) || cuotas < 2 || cuotas > 36) {
      setPurchaseError("Seleccioná una cantidad de cuotas válida entre 2 y 36.");
      return;
    }
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate) ||
      Number.isNaN(new Date(`${purchaseDate}T00:00:00`).getTime())
    ) {
      setPurchaseError("Ingresá una fecha de compra válida.");
      return;
    }

    const selectedCategoryId = purchaseCategory || defaultPurchaseCategoryId;
    if (!selectedCategoryId) {
      setPurchaseError("Seleccioná una categoría válida.");
      return;
    }

    setIsSubmitting(true);
    try {
      await onAddInstallmentPurchase({
        type: "gasto",
        amount: Math.round(total * 100) / 100,
        description: cleanDesc,
        merchant: cleanMerchant || cleanDesc.slice(0, 80),
        categoryId: selectedCategoryId,
        cardId: installmentCardId,
        installments: cuotas,
        date: purchaseDate,
        authorName: activeMember,
      });

      setPurchaseDesc("");
      setPurchaseMerchant("");
      setPurchaseAmount("");
      setPurchaseInstallments("6");
      setInstallmentCardId(null);
    } catch (err: unknown) {
      setPurchaseError(
        err instanceof Error
          ? err.message
          : "No se pudo registrar la compra en cuotas."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const ownerOptions =
    profile.sharedAccountActive && profile.partnerName
      ? [
          profile.name.split(" ")[0] || "Titular",
          profile.partnerName.split(" ")[0] || "Pareja",
          "Compartida",
        ]
      : [profile.name.split(" ")[0] || "Titular", "Compartida"];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
            Tarjetas y cuotas
          </h2>
          <p className="text-sm text-slate-500">
            Controlá cierres, vencimientos y compras en cuotas asociadas.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCardError(null);
            setShowNewCardModal(true);
          }}
          className="min-h-[44px] px-4 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Alta de tarjeta</span>
        </button>
      </div>

      {screenError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{screenError}</span>
        </div>
      )}

      {cardSummaries.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <CreditCardIcon className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-base font-medium text-slate-800">
            Todavía no agregaron tarjetas
          </p>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Cargá las tarjetas del hogar con su día de cierre y vencimiento para calcular automáticamente sus cuotas futuras.
          </p>
          <button
            type="button"
            onClick={() => setShowNewCardModal(true)}
            className="mt-5 min-h-[44px] px-5 rounded-xl bg-[#0F766E] text-white text-sm font-medium cursor-pointer"
          >
            Agregar primera tarjeta
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {cardSummaries.map((summary) => {
            const { card } = summary;
            const cardTxIds = Array.from(
              new Set(
                schedule
                  .filter(
                    (s) =>
                      s.cardId === card.id &&
                      s.totalInstallments > 1 &&
                      s.dueDate >= today
                  )
                  .map((s) => s.transactionId)
              )
            );

            const activePurchases = cardTxIds.map((txId) => {
              const items = schedule.filter((s) => s.transactionId === txId);
              const remainingItems = items.filter((s) => s.dueDate >= today);
              const first = items[0];
              const nextItem = remainingItems[0];
              return {
                txId,
                description: first.description,
                authorName: first.authorName,
                nextNumber: nextItem.installmentNumber,
                totalInstallments: first.totalInstallments,
                monthlyAmount: nextItem.amount,
                remainingTotal: remainingItems.reduce((sum, i) => sum + i.amount, 0),
                nextDueDate: nextItem.dueDate,
              };
            });

            return (
              <section
                key={card.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        {card.bank} · {card.network} · Titular: {card.ownerName}
                      </p>
                      <h3 className="text-lg font-semibold text-slate-900 mt-0.5">
                        {card.name}{" "}
                        <span className="font-mono-tabular text-slate-400 text-sm font-normal">
                          •••• {card.last4}
                        </span>
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleDeleteCardClick(card.id)}
                      aria-label={`Eliminar tarjeta ${card.name}`}
                      className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-4 py-4 border-y border-slate-100">
                    <div>
                      <p className="text-xs text-slate-500 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Fecha cierre</span>
                      </p>
                      <p className="text-sm font-semibold text-slate-900 mt-1 font-mono-tabular">
                        Día {card.closingDay} ({formatShortDate(summary.nextClosingDate)})
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Fecha vencimiento</p>
                      <p className="text-sm font-semibold text-slate-900 mt-1 font-mono-tabular">
                        Día {card.dueDay} ({formatShortDate(summary.nextDueDate)})
                      </p>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <p className="text-xs text-slate-500">Próximo resumen</p>
                      <p className="text-base font-bold text-[#0F766E] mt-0.5 font-mono-tabular">
                        {formatCurrency(summary.nextDueAmount)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-slate-400" />
                        <span>Compras en cuotas asociadas</span>
                      </p>
                      <span className="text-xs font-mono-tabular text-slate-500">
                        Restante: {formatCurrency(summary.totalCommittedRemaining)}
                      </span>
                    </div>

                    {activePurchases.length === 0 ? (
                      <p className="text-xs text-slate-500 py-3">
                        No hay compras en cuotas pendientes en esta tarjeta.
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-100">
                        {activePurchases.map((p) => (
                          <li
                            key={p.txId}
                            className="py-2.5 flex items-center justify-between gap-3 text-sm"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">
                                {p.description}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5">
                                Cuota {p.nextNumber}/{p.totalInstallments} · Próx.{" "}
                                {formatShortDate(p.nextDueDate)} · {p.authorName}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="font-semibold font-mono-tabular text-slate-900">
                                {formatCurrency(p.monthlyAmount)}/mes
                              </p>
                              <p className="text-xs text-slate-400 font-mono-tabular">
                                Resta {formatCurrency(p.remainingTotal)}
                              </p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPurchaseError(null);
                    setPurchaseCategory(defaultPurchaseCategoryId);
                    setInstallmentCardId(card.id);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Registrar compra en cuotas en esta tarjeta</span>
                </button>
              </section>
            );
          })}
        </div>
      )}

      {/* Modal: Alta de tarjeta */}
      {showNewCardModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowNewCardModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Alta de tarjeta"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto pb-safe bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Alta de tarjeta</h3>
              <button
                type="button"
                onClick={() => setShowNewCardModal(false)}
                aria-label="Cerrar"
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {cardError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{cardError}</span>
              </div>
            )}

            <form onSubmit={handleCreateCard} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="card-bank" className="block text-xs font-medium text-slate-700 mb-1">
                    Banco
                  </label>
                  <input
                    id="card-bank"
                    type="text"
                    maxLength={60}
                    value={bank}
                    onChange={(e) => setBank(e.target.value)}
                    placeholder="Ej. Santander"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div>
                  <label htmlFor="card-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Nombre
                  </label>
                  <input
                    id="card-name"
                    type="text"
                    maxLength={60}
                    value={cardName}
                    onChange={(e) => setCardName(e.target.value)}
                    placeholder="Ej. Visa Gold"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="card-network" className="block text-xs font-medium text-slate-700 mb-1">
                    Red
                  </label>
                  <select
                    id="card-network"
                    value={network}
                    onChange={(e) =>
                      setNetwork(e.target.value as "Visa" | "Mastercard" | "Amex")
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
                  >
                    <option value="Visa">Visa</option>
                    <option value="Mastercard">Mastercard</option>
                    <option value="Amex">Amex</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="card-last4" className="block text-xs font-medium text-slate-700 mb-1">
                    Últimos 4 dígitos
                  </label>
                  <input
                    id="card-last4"
                    type="text"
                    maxLength={4}
                    inputMode="numeric"
                    value={last4}
                    onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))}
                    placeholder="1234"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-base sm:text-sm font-mono-tabular focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="card-closing" className="block text-xs font-medium text-slate-700 mb-1">
                    Día cierre
                  </label>
                  <input
                    id="card-closing"
                    type="number"
                    min="1"
                    max="31"
                    step="1"
                    value={closingDay}
                    onChange={(e) => setClosingDay(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-base sm:text-sm font-mono-tabular focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div>
                  <label htmlFor="card-due" className="block text-xs font-medium text-slate-700 mb-1">
                    Día vencimiento
                  </label>
                  <input
                    id="card-due"
                    type="number"
                    min="1"
                    max="31"
                    step="1"
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-base sm:text-sm font-mono-tabular focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor="card-owner" className="block text-xs font-medium text-slate-700 mb-1">
                    Titular
                  </label>
                  <select
                    id="card-owner"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-200 bg-white text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
                  >
                    {ownerOptions.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isSubmitting ? "Guardando..." : "Guardar tarjeta"}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Registrar compra en cuotas */}
      {installmentCardId && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setInstallmentCardId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Registrar compra en cuotas"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto pb-safe bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                Compra en cuotas
              </h3>
              <button
                type="button"
                onClick={() => setInstallmentCardId(null)}
                aria-label="Cerrar"
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {purchaseError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{purchaseError}</span>
              </div>
            )}

            <form onSubmit={handleCreateInstallmentPurchase} className="space-y-4">
              <div>
                <label htmlFor="p-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  Descripción
                </label>
                <input
                  id="p-desc"
                  type="text"
                  maxLength={160}
                  value={purchaseDesc}
                  onChange={(e) => setPurchaseDesc(e.target.value)}
                  placeholder="Ej. Heladera Samsung"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="p-amount" className="block text-xs font-medium text-slate-700 mb-1">
                    Monto total ($)
                  </label>
                  <input
                    id="p-amount"
                    type="number"
                    min="1"
                    step="any"
                    value={purchaseAmount}
                    onChange={(e) => setPurchaseAmount(e.target.value)}
                    placeholder="420000"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-base sm:text-sm font-mono-tabular focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div>
                  <label htmlFor="p-cuotas" className="block text-xs font-medium text-slate-700 mb-1">
                    Cuotas
                  </label>
                  <select
                    id="p-cuotas"
                    value={purchaseInstallments}
                    onChange={(e) => setPurchaseInstallments(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
                  >
                    {[2, 3, 6, 9, 12, 18, 24].map((n) => (
                      <option key={n} value={String(n)}>
                        {n} cuotas
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="p-cat" className="block text-xs font-medium text-slate-700 mb-1">
                    Categoría
                  </label>
                  <select
                    id="p-cat"
                    value={purchaseCategory}
                    onChange={(e) => setPurchaseCategory(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
                  >
                    {categories
                      .filter((c) => c.type !== "ingreso")
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="p-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Fecha compra
                  </label>
                  <input
                    id="p-date"
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-base sm:text-sm font-mono-tabular focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="p-merchant" className="block text-xs font-medium text-slate-700 mb-1">
                  Comercio (opcional)
                </label>
                <input
                  id="p-merchant"
                  type="text"
                  maxLength={80}
                  value={purchaseMerchant}
                  onChange={(e) => setPurchaseMerchant(e.target.value)}
                  placeholder="Ej. Garbarino"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-base sm:text-sm focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {isSubmitting
                    ? "Guardando..."
                    : "Guardar y calcular cuotas futuras"}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
