import { amountProblem, availableToPay, centsOf, formatCents, localToday } from './payment-dialogs';
import { paymentQueryOf } from './payment-list/payment-list';
import { paidPercent, transactionQueryOf } from '../transactions/transaction-list/transaction-list';

describe('payment amounts', () => {
  it('parses amounts to whole cents', () => {
    expect(centsOf('12.5')).toBe(1250n);
    expect(centsOf(' 250 ')).toBe(25000n);
    expect(centsOf('0.07')).toBe(7n);
    expect(centsOf('1.234')).toBeNull();
    expect(centsOf('abc')).toBeNull();
    expect(formatCents(1250n)).toBe('12.50');
    expect(formatCents(7n)).toBe('0.07');
    expect(formatCents(-505n)).toBe('-5.05');
  });

  it('explains why an amount cannot be used', () => {
    expect(amountProblem('100', '453.88')).toBeNull();
    expect(amountProblem('453.88', '453.88')).toBeNull();
    expect(amountProblem('453.89', '453.88')).toBe('At most 453.88.');
    expect(amountProblem('0', '10.00')).toMatch(/greater than 0/);
    expect(amountProblem('1,000', '10.00')).toMatch(/like 250/);
    expect(amountProblem('1', '-5.00')).toBe('At most -5.00.');
  });

  it('leaves out pending payments from what can still be recorded', () => {
    const pending = { status: 'PENDING', amount: '100.00' };
    expect(availableToPay('453.88', [])).toBe('453.88');
    expect(availableToPay('453.88', [pending, { status: 'RECEIVED', amount: '50.00' }])).toBe('353.88');
    expect(availableToPay('50.00', [pending])).toBe('0.00');
    expect(availableToPay('-20.00', [])).toBe('0.00');
  });

  it('formats the local date', () => {
    expect(localToday(new Date(2026, 2, 7))).toBe('2026-03-07');
  });
});

describe('payment and transaction lists', () => {
  it('builds the payment query', () => {
    const q = paymentQueryOf({
      page: 2,
      pageSize: 25,
      sort: { active: 'amount', direction: 'asc' },
      search: '  ana ',
      status: 'RECEIVED',
      method: '',
      dateFrom: '2026-01-01',
      dateTo: '',
    });
    expect(q).toEqual({
      page: 2,
      pageSize: 25,
      sort: 'amount',
      search: 'ana',
      status: 'RECEIVED',
      method: undefined,
      dateFrom: '2026-01-01',
      dateTo: undefined,
    });
    expect(paymentQueryOf({ ...emptyFilters(), sort: { active: '', direction: '' } }).sort).toBe('-paymentDate');
  });

  it('builds the transaction query', () => {
    const q = transactionQueryOf({ ...emptyFilters(), status: 'REFUND_DUE' });
    expect(q).toMatchObject({ sort: '-transactionDate', status: 'REFUND_DUE', search: undefined });
  });

  it('caps the paid share between 0 and 100', () => {
    expect(paidPercent({ totalAmount: '200.00', amountReceived: '50.00' })).toBe(25);
    expect(paidPercent({ totalAmount: '100.00', amountReceived: '130.00' })).toBe(100);
    expect(paidPercent({ totalAmount: '0.00', amountReceived: '0.00' })).toBe(0);
    expect(paidPercent({ totalAmount: '100.00', amountReceived: '-5.00' })).toBe(0);
  });
});

function emptyFilters() {
  return {
    page: 1,
    pageSize: 25,
    sort: { active: '', direction: '' as const },
    search: '',
    status: '' as const,
    method: '' as const,
    dateFrom: '',
    dateTo: '',
  };
}
