import { RoleCode } from '../auth/auth.models';
import { ListQuery } from './master-data.models';

export interface AdminUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber: string | null;
  role: RoleCode;
  isActive: boolean;
  isEmailVerified: boolean;
  isLocked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserQuery extends ListQuery {
  role?: RoleCode;
  isActive?: boolean;
}

export interface UserInput {
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber?: string | null;
  password: string;
  role: RoleCode;
  isActive?: boolean;
}

export type UserUpdate = Partial<Pick<UserInput, 'firstName' | 'lastName' | 'mobileNumber' | 'role'>>;

export interface AuditEntry {
  id: string;
  action: string;
  module: string;
  entityType: string;
  entityId: string | null;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  userId: string | null;
  user: { id: string; firstName: string; lastName: string; email: string } | null;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
}

export interface AuditQuery extends ListQuery {
  module?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  userId?: string;
  /** ISO date-times (from inclusive, to exclusive). */
  from?: string;
  to?: string;
}

export interface AuditFacets {
  modules: string[];
  actions: string[];
  entityTypes: string[];
}

export type ReminderDecision = 'SEND' | 'NO_EMAIL' | 'PENDING_PAYMENT' | 'RECENTLY_REMINDED' | 'LIMIT_REACHED' | 'TURNED_OFF';

export interface PlannedReminder {
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  email: string | null;
  dueDate: string;
  daysOverdue: number;
  balanceDue: string;
  remindersSent: number;
  lastReminderAt: string | null;
  hasPendingPayment: boolean;
  decision: ReminderDecision;
  nextReminderAt: string | null;
}

export interface ReminderRunCounts {
  trigger: 'SCHEDULER' | 'ADMIN';
  today: string;
  mailEnabled: boolean;
  overdue: number;
  sent: number;
  failed: number;
  decisions: Partial<Record<ReminderDecision, number>>;
}

export interface ReminderPreview {
  today: string;
  mailEnabled: boolean;
  schedulerEnabled: boolean;
  settings: { overdueGraceDays: number; reminderIntervalDays: number; reminderMax: number };
  decisions: Partial<Record<ReminderDecision, number>>;
  invoices: PlannedReminder[];
  lastRun: (ReminderRunCounts & { at: string }) | null;
}

export interface ReminderRun extends ReminderRunCounts {
  outcomes: {
    invoiceId: string;
    invoiceNumber: string;
    customerName: string;
    decision: ReminderDecision;
    emailStatus: 'SENT' | 'FAILED' | 'SKIPPED' | null;
    error: string | null;
  }[];
}

export const DECISION_LABEL: Record<ReminderDecision, string> = {
  SEND: 'Reminder due',
  NO_EMAIL: 'No email address',
  PENDING_PAYMENT: 'Payment pending',
  RECENTLY_REMINDED: 'Reminded recently',
  LIMIT_REACHED: 'Limit reached',
  TURNED_OFF: 'Reminders off',
};
