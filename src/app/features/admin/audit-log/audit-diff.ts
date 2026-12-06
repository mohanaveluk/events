export interface DiffRow {
  key: string;
  before: string | null;
  after: string | null;
  changed: boolean;
}

/** A value as one readable line: strings as-is, everything else as JSON; absent is null. */
export function showValue(v: unknown): string | null {
  if (v === undefined) return null;
  if (v === null) return 'null';
  if (typeof v === 'string') return v;
  return JSON.stringify(v);
}

/**
 * Old and new values side by side, one row per key in either, in key order.
 * Changed rows first, so an update with many unchanged fields reads at a glance.
 */
export function diffValues(oldValues: Record<string, unknown> | null, newValues: Record<string, unknown> | null): DiffRow[] {
  const keys = [...new Set([...Object.keys(oldValues ?? {}), ...Object.keys(newValues ?? {})])].sort();
  const rows = keys.map((key) => {
    const before = oldValues ? showValue(oldValues[key]) : null;
    const after = newValues ? showValue(newValues[key]) : null;
    return { key, before, after, changed: !!oldValues && !!newValues && before !== after };
  });
  return [...rows.filter((r) => r.changed), ...rows.filter((r) => !r.changed)];
}

/** "PAYMENT_RECEIVED" -> "Payment received". */
export const humanize = (code: string): string => {
  const s = code.replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** A YYYY-MM-DD local date as the ISO instant of its start (from) or of the next day's start (to, exclusive). */
export function dayBound(date: string, edge: 'from' | 'to'): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, edge === 'from' ? d : d + 1).toISOString();
}
