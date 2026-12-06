import { dayBound, diffValues, humanize, showValue } from '../audit-log/audit-diff';
import { decisionSummary } from '../reminders/overdue-reminders';
import { userActions, userState } from './user-state';

describe('user state', () => {
  const u = (over: Partial<{ isActive: boolean; isLocked: boolean; lastLoginAt: string | null }> = {}) => ({
    isActive: true,
    isLocked: false,
    lastLoginAt: '2026-12-01T10:00:00Z',
    ...over,
  });

  it('puts locked first, then registrations awaiting approval, then inactive', () => {
    expect(userState(u({ isLocked: true, isActive: false })).label).toBe('Locked');
    expect(userState(u({ isActive: false, lastLoginAt: null }))).toEqual({ label: 'Awaiting approval', tone: 'warn' });
    expect(userState(u({ isActive: false })).label).toBe('Inactive');
    expect(userState(u())).toEqual({ label: 'Active', tone: 'ok' });
  });

  it('never offers to deactivate yourself, and only offers what applies', () => {
    expect(userActions(u(), true).deactivate).toBe(false);
    expect(userActions(u(), false)).toMatchObject({ deactivate: true, activate: false, unlock: false, resetLink: true });
    expect(userActions(u({ isActive: false, isLocked: true }), false)).toMatchObject({ activate: true, unlock: true, resetLink: false });
  });
});

describe('audit diff', () => {
  it('lists changed fields first and shows absent values as null', () => {
    const rows = diffValues({ status: 'DRAFT', total: '10.00', note: 'x' }, { status: 'ISSUED', total: '10.00', issuedAt: '2026-12-05' });
    expect(rows.map((r) => [r.key, r.changed])).toEqual([
      ['issuedAt', true],
      ['note', true],
      ['status', true],
      ['total', false],
    ]);
    expect(rows.find((r) => r.key === 'issuedAt')).toMatchObject({ before: null, after: '2026-12-05' });
  });

  it('marks nothing changed when only one side was recorded', () => {
    expect(diffValues(null, { a: 1 })).toEqual([{ key: 'a', before: null, after: '1', changed: false }]);
    expect(diffValues(null, null)).toEqual([]);
  });

  it('formats values and codes', () => {
    expect(showValue({ a: [1] })).toBe('{"a":[1]}');
    expect(showValue(null)).toBe('null');
    expect(humanize('PASSWORD_RESET_REQUESTED')).toBe('Password reset requested');
  });

  it('turns a date range into local-midnight bounds, the end exclusive', () => {
    expect(dayBound('2026-12-05', 'from')).toBe(new Date(2026, 11, 5).toISOString());
    expect(dayBound('2026-12-31', 'to')).toBe(new Date(2027, 0, 1).toISOString());
    expect(dayBound('', 'from')).toBeUndefined();
  });
});

describe('reminder summary', () => {
  it('reads the decision counts in a fixed order', () => {
    expect(decisionSummary({ NO_EMAIL: 1, SEND: 3 })).toBe('3 due now, 1 without an email address');
    expect(decisionSummary({})).toBe('nothing overdue');
  });
});
