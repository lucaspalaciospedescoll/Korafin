export type TransactionType = "gasto" | "ingreso";

export type ScreenId =
  | "dashboard"
  | "movimientos"
  | "voz"
  | "tarjetas"
  | "configuracion";

export interface HouseholdMember {
  usuarioId: string;
  nombre: string;
  email: string;
  rol: "admin" | "pareja";
}

export interface HouseholdInvitation {
  id: string;
  hogarId: string;
  emailInvitado: string;
  estado: "pendiente" | "aceptada" | "revocada";
  createdAt: string;
  hogarNombre?: string;
}

export interface UserProfile {
  id: string;
  hogarId: string;
  hogarNombre: string;
  name: string;
  email: string;
  role: "admin" | "pareja";
  members: HouseholdMember[];
  partnerName: string;
  partnerEmail: string;
  sharedAccountActive: boolean;
  nextPaydayDay: number; // 1-28
  monthlyIncomeGoal: number;
}

export interface Category {
  id: string;
  name: string;
  type: TransactionType | "ambos";
  isSystem?: boolean;
}

export interface Card {
  id: string;
  name: string;
  bank: string;
  network: "Visa" | "Mastercard" | "Amex";
  last4: string;
  closingDay: number; // 1-31
  dueDay: number; // 1-31
  ownerName: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  description: string;
  merchant: string;
  categoryId: string;
  cardId: string | null;
  compraCuotaId?: string | null;
  installments: number;
  date: string; // YYYY-MM-DD
  authorId?: string;
  authorName: string;
  fromVoice?: boolean;
  learnedHabitUsed?: boolean;
}

export interface LearnedHabit {
  id: string;
  keyword: string;
  categoryId: string;
  cardId: string | null;
  timesApplied: number;
  updatedAt: string;
}

export interface ScheduledInstallment {
  transactionId: string;
  description: string;
  merchant: string;
  categoryId: string;
  cardId: string;
  authorName: string;
  installmentNumber: number;
  totalInstallments: number;
  amount: number;
  dueDate: Date;
  dueDateIso: string;
  closingDateIso: string;
  purchaseDateIso: string;
}

export interface MonthlyProjection {
  monthKey: string; // YYYY-MM
  label: string;
  total: number;
  installmentCount: number;
}

export interface CardStatementSummary {
  card: Card;
  nextClosingDate: Date;
  nextDueDate: Date;
  daysUntilDue: number;
  nextDueAmount: number;
  activeInstallmentsCount: number;
  totalCommittedRemaining: number;
}

export interface VoiceParsedDraft {
  type: TransactionType;
  amount: number;
  description: string;
  merchant: string;
  categoryId: string;
  cardId: string | null;
  installments: number;
  appliedHabit: boolean;
}

export interface WorkspaceSnapshot {
  profile: UserProfile;
  categories: Category[];
  cards: Card[];
  transactions: Transaction[];
  learnedHabits: LearnedHabit[];
  outgoingInvitations: HouseholdInvitation[];
  incomingInvitations: HouseholdInvitation[];
}
