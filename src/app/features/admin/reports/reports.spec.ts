import { convertToParamMap } from '@angular/router';

import { ReportColumn } from '../../../core/api/reports.models';
import { barPath } from './charts/bar-chart';
import { compactMoney, labelStride, niceScale, shortPeriod, showLabel, spreadLabels } from './charts/chart-scale';
import { monthEndLabel, monthSeries } from './finance-dashboard/finance-dashboard';
import { cellLink, cellTone, nextSort, queryFromParams } from './report-viewer/report-viewer';

describe('chart scales', () => {
  it('starts at zero and ends on round numbers', () => {
    expect(niceScale([0, 937])).toEqual({ min: 0, max: 1000, ticks: [0, 250, 500, 750, 1000] });
    expect(niceScale([12.5, 40])).toEqual({ min: 0, max: 40, ticks: [0, 10, 20, 30, 40] });
    expect(niceScale([-120, 300]).ticks).toContain(0);
    expect(niceScale([-120, 300]).min).toBeLessThanOrEqual(-120);
    expect(niceScale([0, 0])).toEqual({ min: 0, max: 1, ticks: [0, 1] });
    expect(niceScale([])).toEqual({ min: 0, max: 1, ticks: [0, 1] });
  });

  it('prints short money and month names', () => {
    expect(compactMoney(0)).toBe('$0');
    expect(compactMoney(950)).toBe('$950');
    expect(compactMoney(1250)).toBe('$1.3k');
    expect(compactMoney(12000)).toBe('$12k');
    expect(compactMoney(-3_400_000)).toBe('-$3.4M');
    expect(compactMoney(500, 'EUR')).toBe('€500');
    expect(shortPeriod('2026-03')).toBe('Mar');
    expect(shortPeriod('2026-03', true)).toBe('Mar 26');
    expect(shortPeriod('2026')).toBe('2026');
  });

  it('thins axis labels and keeps end labels apart', () => {
    expect(labelStride(12, 600)).toBe(1);
    expect(labelStride(24, 400)).toBe(3);
    // Every other month of 12, but November gives way to the last label.
    expect([...Array(12).keys()].filter((i) => showLabel(i, 12, 2))).toEqual([0, 2, 4, 6, 8, 11]);
    expect(spreadLabels([100, 104, 50], 14, 0, 200)).toEqual([100, 114, 50]);
    expect(spreadLabels([198, 199], 14, 0, 200)).toEqual([186, 200]);
  });

  it('rounds only the far end of a bar', () => {
    expect(barPath(10, 20, 100, 40)).toBe('M10.0,100.0L10.0,44.0Q10.0,40.0 14.0,40.0L26.0,40.0Q30.0,40.0 30.0,44.0L30.0,100.0Z');
    // Negative bar: grows down, rounded at the bottom.
    expect(barPath(0, 10, 50, 80)).toContain('L0.0,76.0Q0.0,80.0');
    expect(barPath(0, 10, 50, 50)).toBe('');
  });
});

describe('finance dashboard', () => {
  it('lines up tax with the sales months', () => {
    const m = monthSeries({
      monthly: [
        { period: '2025-12', sales: '0', invoiced: '0', credits: '0', collected: '5.00', netSales: '0.00' },
        { period: '2026-01', sales: '90', invoiced: '100', credits: '10', collected: '40.00', netSales: '90.00' },
      ],
      taxTrend: [{ period: '2026-01', charged: '7.00', collected: '3.00' }],
    });
    expect(m.labels).toEqual(['Dec 2025', 'Jan 2026']);
    expect(m.short).toEqual(['Dec 25', 'Jan 26']);
    expect(m.sales.map((s) => s.values)).toEqual([
      [0, 90],
      [5, 40],
    ]);
    expect(m.tax.map((s) => s.values)).toEqual([
      [0, 7],
      [0, 3],
    ]);
  });

  it('names month ends', () => {
    expect(monthEndLabel('2026-02-28')).toBe('End of Feb 2026');
    expect(monthEndLabel('2026-03-14')).toBe('Mar 2026 (to the 14th)');
    expect(monthEndLabel('2026-03-22')).toBe('Mar 2026 (to the 22nd)');
    expect(monthEndLabel('2026-03-11')).toBe('Mar 2026 (to the 11th)');
  });
});

describe('report viewer', () => {
  const col = (over: Partial<ReportColumn>): ReportColumn => ({ key: 'x', header: 'X', ...over });

  it('reads the URL into a query', () => {
    expect(queryFromParams(convertToParamMap({ from: '2026-01-01', page: '3', pageSize: '50', status: '', junk: 'x' }))).toEqual({
      from: '2026-01-01',
      page: 3,
      pageSize: 50,
    });
    expect(queryFromParams(convertToParamMap({ page: '-2', pageSize: '1000' }))).toEqual({ page: 1 });
  });

  it('sorts amounts largest first and flips on a second click', () => {
    const money = col({ key: 'grandTotal', kind: 'money' });
    const name = col({ key: 'customerName', kind: 'text' });
    expect(nextSort('-docDate', money)).toBe('-grandTotal');
    expect(nextSort('-grandTotal', money)).toBe('grandTotal');
    expect(nextSort('grandTotal', money)).toBe('-grandTotal');
    expect(nextSort('-docDate', name)).toBe('customerName');
  });

  it('colours statuses and links ids', () => {
    const status = col({ key: 'status', labels: { OVERDUE: 'Overdue' } });
    expect(cellTone('invoices', status, 'OVERDUE')).toBe('bad');
    expect(cellTone('invoices', status, 'PAID')).toBe('ok');
    expect(cellTone('payments', status, 'PENDING')).toBe('info');
    expect(cellTone('outstanding', col({ key: 'aging', labels: {} }), 'D31_60')).toBe('bad');
    expect(cellTone('invoices', col({ key: 'invoiceNumber' }), 'X')).toBeNull();

    expect(cellLink(col({ key: 'invoiceNumber' }), { invoiceId: 'i1' })).toEqual(['/admin/invoices', 'i1']);
    expect(cellLink(col({ key: 'customerName' }), { customerId: 'c1' })).toEqual(['/admin/customers', 'c1']);
    expect(cellLink(col({ key: 'customerName' }), {})).toBeNull();
  });
});
