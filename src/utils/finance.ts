import type {
  Card,
  CardStatementSummary,
  LearnedHabit,
  MonthlyProjection,
  ScheduledInstallment,
  Transaction,
  UserProfile,
} from "../types";

export function formatCurrency(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = new Intl.NumberFormat("es-AR", {
    maximumFractionDigits: 0,
  }).format(abs);
  return amount < 0 ? `-$${formatted}` : `$${formatted}`;
}

export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatShortDate(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === "string" ? parseIsoDate(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat("es-AR", {
    day: "numeric",
    month: "short",
  }).format(date);
}

export function formatFullDate(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === "string" ? parseIsoDate(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat("es-AR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function clampDayInMonth(year: number, monthIndex: number, day: number): Date {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return new Date(year, monthIndex, Math.min(day, lastDay));
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function diffDays(from: Date, to: Date): number {
  const a = startOfDay(from).getTime();
  const b = startOfDay(to).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function getNextPayday(nextPaydayDay: number, referenceDate = new Date()): {
  date: Date;
  dateIso: string;
  daysLeft: number;
  lastPaydayDate: Date;
} {
  const today = startOfDay(referenceDate);
  let candidate = clampDayInMonth(today.getFullYear(), today.getMonth(), nextPaydayDay);
  if (candidate < today) {
    candidate = clampDayInMonth(today.getFullYear(), today.getMonth() + 1, nextPaydayDay);
  }
  const lastPaydayDate = clampDayInMonth(candidate.getFullYear(), candidate.getMonth() - 1, nextPaydayDay);
  return {
    date: candidate,
    dateIso: toIsoDate(candidate),
    daysLeft: diffDays(today, candidate),
    lastPaydayDate,
  };
}

function getDueDateForClosing(closingYear: number, closingMonthIndex: number, closingDay: number, dueDay: number): Date {
  if (dueDay > closingDay) {
    return clampDayInMonth(closingYear, closingMonthIndex, dueDay);
  }
  return clampDayInMonth(closingYear, closingMonthIndex + 1, dueDay);
}

export function generateInstallmentSchedule(
  transactions: Transaction[],
  cards: Card[]
): ScheduledInstallment[] {
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const items: ScheduledInstallment[] = [];

  for (const tx of transactions) {
    if (tx.type !== "gasto" || !tx.cardId) continue;
    const card = cardMap.get(tx.cardId);
    if (!card) continue;

    const purchaseDate = parseIsoDate(tx.date);
    const totalInstallments = Math.max(1, tx.installments || 1);
    const perInstallment = tx.amount / totalInstallments;

    // Determine first closing month
    let firstClosingYear = purchaseDate.getFullYear();
    let firstClosingMonth = purchaseDate.getMonth();
    const thisMonthClosing = clampDayInMonth(firstClosingYear, firstClosingMonth, card.closingDay);
    if (purchaseDate > thisMonthClosing) {
      firstClosingMonth += 1;
    }

    for (let i = 0; i < totalInstallments; i++) {
      const closingDate = clampDayInMonth(firstClosingYear, firstClosingMonth + i, card.closingDay);
      const dueDate = getDueDateForClosing(
        closingDate.getFullYear(),
        closingDate.getMonth(),
        card.closingDay,
        card.dueDay
      );

      items.push({
        transactionId: tx.id,
        description: tx.description,
        merchant: tx.merchant,
        categoryId: tx.categoryId,
        cardId: card.id,
        authorName: tx.authorName,
        installmentNumber: i + 1,
        totalInstallments,
        amount: perInstallment,
        dueDate,
        dueDateIso: toIsoDate(dueDate),
        closingDateIso: toIsoDate(closingDate),
        purchaseDateIso: tx.date,
      });
    }
  }

  return items.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
}

export function getCardSummaries(
  cards: Card[],
  schedule: ScheduledInstallment[],
  referenceDate = new Date()
): CardStatementSummary[] {
  const today = startOfDay(referenceDate);

  return cards.map((card) => {
    // Next due date >= today
    let closingCandidate = clampDayInMonth(today.getFullYear(), today.getMonth(), card.closingDay);
    let dueCandidate = getDueDateForClosing(
      closingCandidate.getFullYear(),
      closingCandidate.getMonth(),
      card.closingDay,
      card.dueDay
    );

    if (dueCandidate < today) {
      closingCandidate = clampDayInMonth(today.getFullYear(), today.getMonth() + 1, card.closingDay);
      dueCandidate = getDueDateForClosing(
        closingCandidate.getFullYear(),
        closingCandidate.getMonth(),
        card.closingDay,
        card.dueDay
      );
    }

    // If closing already passed for this due cycle, display next upcoming closing date >= today
    const nextClosingDate =
      closingCandidate >= today
        ? closingCandidate
        : clampDayInMonth(today.getFullYear(), today.getMonth() + 1, card.closingDay);

    const cardItems = schedule.filter((item) => item.cardId === card.id);
    const nextDueIso = toIsoDate(dueCandidate);

    const nextDueAmount = cardItems
      .filter((item) => item.dueDateIso === nextDueIso)
      .reduce((sum, item) => sum + item.amount, 0);

    const futureInstallments = cardItems.filter(
      (item) => item.dueDate >= today && item.totalInstallments > 1
    );

    const activeInstallmentsTxIds = new Set(futureInstallments.map((item) => item.transactionId));
    const totalCommittedRemaining = cardItems
      .filter((item) => item.dueDate >= today && item.totalInstallments > 1)
      .reduce((sum, item) => sum + item.amount, 0);

    return {
      card,
      nextClosingDate,
      nextDueDate: dueCandidate,
      daysUntilDue: diffDays(today, dueCandidate),
      nextDueAmount,
      activeInstallmentsCount: activeInstallmentsTxIds.size,
      totalCommittedRemaining,
    };
  });
}

export function getFutureMonthlyProjections(
  schedule: ScheduledInstallment[],
  referenceDate = new Date(),
  monthsAhead = 6
): MonthlyProjection[] {
  const today = startOfDay(referenceDate);
  const projections: MonthlyProjection[] = [];

  for (let i = 0; i < monthsAhead; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = new Intl.DateTimeFormat("es-AR", {
      month: "short",
      year: "2-digit",
    }).format(d);

    const monthItems = schedule.filter((item) => {
      const itemKey = item.dueDateIso.slice(0, 7);
      return itemKey === monthKey && item.dueDate >= today && item.totalInstallments > 1;
    });

    projections.push({
      monthKey,
      label: label.charAt(0).toUpperCase() + label.slice(1),
      total: monthItems.reduce((sum, item) => sum + item.amount, 0),
      installmentCount: monthItems.length,
    });
  }

  return projections;
}

export function calculateDashboardMetrics(
  profile: UserProfile,
  transactions: Transaction[],
  cards: Card[],
  referenceDate = new Date()
) {
  const today = startOfDay(referenceDate);
  const payday = getNextPayday(profile.nextPaydayDay, today);
  const schedule = generateInstallmentSchedule(transactions, cards);
  const cardSummaries = getCardSummaries(cards, schedule, today);

  // Period transactions since last payday
  const periodTxs = transactions.filter((tx) => {
    const d = parseIsoDate(tx.date);
    return d >= payday.lastPaydayDate && d <= today;
  });

  const periodIncome = periodTxs
    .filter((tx) => tx.type === "ingreso")
    .reduce((sum, tx) => sum + tx.amount, 0);

  const periodCashDebitSpent = periodTxs
    .filter((tx) => tx.type === "gasto" && !tx.cardId)
    .reduce((sum, tx) => sum + tx.amount, 0);

  // Card statements due strictly before or on next payday (and >= today)
  const upcomingCardDueBeforePayday = cardSummaries
    .filter((cs) => cs.nextDueDate >= today && cs.nextDueDate <= payday.date)
    .reduce((sum, cs) => sum + cs.nextDueAmount, 0);

  const availableUntilPayday = periodIncome - periodCashDebitSpent - upcomingCardDueBeforePayday;

  // Earliest upcoming card statement with amount > 0 (or earliest card due date)
  const sortedByDue = [...cardSummaries].sort((a, b) => {
    if (a.nextDueAmount > 0 && b.nextDueAmount === 0) return -1;
    if (a.nextDueAmount === 0 && b.nextDueAmount > 0) return 1;
    return a.nextDueDate.getTime() - b.nextDueDate.getTime();
  });

  const nextDueCard = sortedByDue[0] ?? null;

  const totalCommittedInInstallments = schedule
    .filter((item) => item.dueDate >= today && item.totalInstallments > 1)
    .reduce((sum, item) => sum + item.amount, 0);

  const monthlyProjections = getFutureMonthlyProjections(schedule, today, 6);

  return {
    payday,
    periodIncome,
    periodCashDebitSpent,
    upcomingCardDueBeforePayday,
    availableUntilPayday,
    nextDueCard,
    totalCommittedInInstallments,
    monthlyProjections,
    cardSummaries,
    schedule,
  };
}

export function matchLearnedHabit(
  text: string,
  habits: LearnedHabit[]
): LearnedHabit | null {
  const normalized = text.toLowerCase();
  const sorted = [...habits].sort((a, b) => b.keyword.length - a.keyword.length);
  for (const habit of sorted) {
    if (normalized.includes(habit.keyword.toLowerCase())) {
      return habit;
    }
  }
  return null;
}
