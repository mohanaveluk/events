import { TaxRate } from '../../../core/api/taxes.models';
import { combinedRates, percentLabel, rateState } from './tax-rates/tax-rates';
import { periodLabel, rangeFor } from './tax-report/tax-report';

const rate = (over: Partial<TaxRate>): TaxRate => ({
  id: 'r1',
  jurisdictionId: 'state',
  jurisdictionName: 'State',
  name: 'State tax',
  ratePercent: '6.2500',
  effectiveFrom: '2020-01-01',
  effectiveTo: null,
  isActive: true,
  taxCategories: [{ id: 'rental', code: 'RENTAL', name: 'Rentals' }],
  createdAt: '',
  updatedAt: '',
  ...over,
});

describe('tax rates', () => {
  it('knows where a rate stands on a day', () => {
    expect(rateState(rate({}), '2026-06-01')).toBe('CURRENT');
    expect(rateState(rate({ effectiveFrom: '2026-07-01' }), '2026-06-01')).toBe('SCHEDULED');
    expect(rateState(rate({ effectiveTo: '2026-05-31' }), '2026-06-01')).toBe('ENDED');
    expect(rateState(rate({ effectiveTo: '2026-06-01' }), '2026-06-01')).toBe('CURRENT');
    expect(rateState(rate({ isActive: false }), '2026-06-01')).toBe('INACTIVE');
    expect(percentLabel('6.2500')).toBe('6.25%');
  });

  it('adds up what each category is charged today, exactly', () => {
    const jurisdictions = [
      { id: 'state', name: 'State', isActive: true },
      { id: 'city', name: 'City', isActive: true },
      { id: 'old', name: 'Old district', isActive: false },
    ];
    const categories = [
      { id: 'rental', code: 'RENTAL', name: 'Rentals', isActive: true },
      { id: 'delivery', code: 'DELIVERY', name: 'Delivery', isActive: true },
      { id: 'gone', code: 'GONE', name: 'Gone', isActive: false },
    ];
    const rates = [
      rate({}),
      rate({ id: 'r2', jurisdictionId: 'city', ratePercent: '2.0000' }),
      rate({ id: 'r3', jurisdictionId: 'old', ratePercent: '1.0000' }),
      rate({ id: 'r4', ratePercent: '9.0000', effectiveFrom: '2027-01-01' }),
      rate({ id: 'r5', jurisdictionId: 'city', ratePercent: '0.1000', taxCategories: [{ id: 'delivery', code: 'DELIVERY', name: 'Delivery' }] }),
      rate({ id: 'r6', jurisdictionId: 'city', ratePercent: '0.2000', taxCategories: [{ id: 'delivery', code: 'DELIVERY', name: 'Delivery' }], effectiveTo: '2025-12-31' }),
    ];
    const out = combinedRates(jurisdictions, rates, categories, '2026-06-01');
    expect(out.map((c) => [c.category.code, c.total, c.parts.map((p) => p.jurisdiction)])).toEqual([
      ['RENTAL', '8.25', ['State', 'City']],
      ['DELIVERY', '0.1', ['City']],
    ]);
  });
});

describe('tax report', () => {
  it('turns presets into date ranges', () => {
    expect(rangeFor('this-month', '2026-02-10')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(rangeFor('this-month', '2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(rangeFor('this-quarter', '2026-05-10')).toEqual({ from: '2026-04-01', to: '2026-06-30' });
    expect(rangeFor('last-quarter', '2026-02-10')).toEqual({ from: '2025-10-01', to: '2025-12-31' });
    expect(rangeFor('last-quarter', '2026-11-10')).toEqual({ from: '2026-07-01', to: '2026-09-30' });
    expect(rangeFor('this-year', '2026-11-10')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(rangeFor('last-year', '2026-11-10')).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  });

  it('labels periods', () => {
    expect(periodLabel('2026-03')).toBe('Mar 2026');
    expect(periodLabel('2026-Q4')).toBe('Q4 2026');
    expect(periodLabel('2026')).toBe('2026');
  });
});
