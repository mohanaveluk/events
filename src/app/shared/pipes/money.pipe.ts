import { Pipe, PipeTransform } from '@angular/core';

const formatters = new Map<string, Intl.NumberFormat>();

/**
 * Formats an API decimal string ("1250.00") as currency for display only.
 * Amounts are never calculated in the browser: the API is authoritative.
 */
@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(value: string | number | null | undefined, currency = 'USD'): string {
    if (value === null || value === undefined || value === '') return '—';
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) return String(value);
    let f = formatters.get(currency);
    if (!f) {
      f = new Intl.NumberFormat('en-US', { style: 'currency', currency });
      formatters.set(currency, f);
    }
    return f.format(n);
  }
}
