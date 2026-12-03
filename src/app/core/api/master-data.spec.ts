import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup } from '@angular/forms';

import { customerRules } from '../../features/admin/customers/customer-form/customer-form';
import { MONEY_PATTERN } from '../../features/admin/products/product-form/product-form';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { applyServerErrors, blankToNull } from './form-errors';
import { toParams } from './master-data.api';

describe('toParams', () => {
  it('drops empty values and stringifies the rest', () => {
    const p = toParams({ page: 2, search: '', isActive: false, categoryId: undefined, sort: '-name' });
    expect(p.keys().sort()).toEqual(['isActive', 'page', 'sort']);
    expect(p.get('isActive')).toBe('false');
    expect(p.get('page')).toBe('2');
  });
});

describe('applyServerErrors', () => {
  const form = () => new FormGroup({ email: new FormControl(''), name: new FormControl('') });
  const apiError = (details?: { field: string; message: string }[]) =>
    new HttpErrorResponse({
      status: 400,
      error: { success: false, message: 'Validation failed', error: 'VALIDATION_ERROR', details },
    });

  it('marks matching controls with the API message', () => {
    const f = form();
    const msg = applyServerErrors(f, apiError([{ field: 'email', message: 'Enter an email or phone' }]));
    expect(f.controls.email.errors).toEqual({ server: 'Enter an email or phone' });
    expect(f.controls.email.touched).toBe(true);
    expect(msg).toBe('Please correct the highlighted fields.');
  });

  it('keeps messages for fields the form does not have', () => {
    const msg = applyServerErrors(form(), apiError([{ field: 'items[2].qty', message: 'must be > 0' }]));
    expect(msg).toBe('Validation failed: must be > 0');
  });

  it('returns the plain message when there are no field details', () => {
    const err = new HttpErrorResponse({ status: 409, error: { success: false, message: 'Code in use', error: 'X' } });
    expect(applyServerErrors(form(), err)).toBe('Code in use');
  });

  it('blankToNull trims and clears', () => {
    expect(blankToNull('  ')).toBeNull();
    expect(blankToNull(' a ')).toBe('a');
    expect(blankToNull(undefined)).toBeNull();
  });
});

describe('customerRules', () => {
  const value = (over: Record<string, unknown> = {}) =>
    new FormGroup(
      Object.fromEntries(
        Object.entries({
          customerType: 'INDIVIDUAL',
          firstName: 'Priya',
          lastName: 'Raman',
          businessName: '',
          email: 'p@example.com',
          phoneNumber: '',
          isTaxExempt: false,
          taxExemptNumber: '',
          ...over,
        }).map(([k, v]) => [k, new FormControl(v)]),
      ),
    );

  it('accepts a complete individual', () => {
    expect(customerRules(value())).toBeNull();
  });

  it('mirrors the API rules', () => {
    expect(customerRules(value({ firstName: ' ', lastName: '' }))).toEqual({
      firstNameRequired: true,
      lastNameRequired: true,
    });
    expect(customerRules(value({ customerType: 'BUSINESS' }))).toEqual({ businessNameRequired: true });
    expect(customerRules(value({ email: '', phoneNumber: '' }))).toEqual({ contactRequired: true });
    expect(customerRules(value({ isTaxExempt: true }))).toEqual({ exemptNumberRequired: true });
  });
});

describe('money', () => {
  it('MONEY_PATTERN matches the API rule', () => {
    for (const ok of ['0', '4.5', '4.50', '9999999999.99']) expect(MONEY_PATTERN.test(ok)).toBe(true);
    for (const bad of ['-1', '1.999', '1e3', '', '.5', '1,000']) expect(MONEY_PATTERN.test(bad)).toBe(false);
  });

  it('MoneyPipe formats decimal strings and shows a dash for empty values', () => {
    const pipe = new MoneyPipe();
    expect(pipe.transform('1250.5')).toBe('$1,250.50');
    expect(pipe.transform(null)).toBe('—');
    expect(pipe.transform('')).toBe('—');
  });
});
