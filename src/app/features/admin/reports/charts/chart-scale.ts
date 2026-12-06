/** Chart colours by role (reference palette slots 1–3, validated for colour-blind separation). */
export const SERIES_COLORS = ['#257de0', '#f47230', '#00b894'] as const;

export interface Scale {
  min: number;
  max: number;
  ticks: number[];
}

/** A step of 1, 2, 2.5 or 5 × 10ⁿ that splits `span` into about `count` parts. */
function niceStep(span: number, count: number): number {
  const raw = span / count;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
}

/**
 * A value axis that always includes zero (bars start there) and ends on round numbers.
 * An all-zero series still gets a 0–1 axis so nothing divides by zero.
 */
export function niceScale(values: number[], count = 4): Scale {
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  if (lo === hi) return { min: 0, max: 1, ticks: [0, 1] };
  const step = niceStep(hi - lo, count);
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let t = min; t <= max + step / 2; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  return { min, max, ticks };
}

const SYMBOL: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', INR: '₹', CAD: '$', AUD: '$' };

/** Short money for axes: $0, $950, $1.2k, $12k, $3.4M. */
export function compactMoney(n: number, currency = 'USD'): string {
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  const sym = SYMBOL[currency] ?? '';
  const fmt = (v: number, unit: string) => `${sign}${sym}${Number(v.toFixed(v < 10 ? 1 : 0))}${unit}`;
  if (a >= 1e6) return fmt(a / 1e6, 'M');
  if (a >= 1e3) return fmt(a / 1e3, 'k');
  return `${sign}${sym}${Math.round(a)}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-03' -> 'Mar', or 'Mar 26' when the series spans years; years and dates pass through. */
export function shortPeriod(period: string, withYear = false): string {
  const m = /^(\d{4})-(\d{2})$/.exec(period);
  if (!m) return period;
  return withYear ? `${MONTHS[Number(m[2]) - 1]} ${m[1].slice(2)}` : MONTHS[Number(m[2]) - 1];
}

/** Which of `n` category labels to print so they never crowd (`room` px each at least). */
export function labelStride(n: number, width: number, room = 44): number {
  if (n <= 0 || width <= 0) return 1;
  return Math.max(1, Math.ceil((n * room) / width));
}

/** Every `stride`-th category label, and always the last, dropping one that would crowd it. */
export function showLabel(i: number, n: number, stride: number): boolean {
  if (i === n - 1) return true;
  return i % stride === 0 && n - 1 - i >= stride;
}

/**
 * Pushes end-of-line labels apart vertically so none overlap: input y positions (any order),
 * output positions in the same order, at least `gap` apart, kept within [top, bottom].
 */
export function spreadLabels(ys: number[], gap: number, top: number, bottom: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) {
    if (order[k].y - order[k - 1].y < gap) order[k].y = order[k - 1].y + gap;
  }
  const overflow = order.length ? order[order.length - 1].y - bottom : 0;
  if (overflow > 0) for (const o of order) o.y -= overflow;
  for (let k = 0; k < order.length; k++) {
    order[k].y = Math.max(order[k].y, top + k * gap);
  }
  const out = new Array<number>(ys.length);
  for (const o of order) out[o.i] = o.y;
  return out;
}
