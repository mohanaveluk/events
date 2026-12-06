import { HttpErrorResponse } from '@angular/common/http';

import { applyServerErrors, controlPath } from '../../../core/api/form-errors';
import { InvoiceItem } from '../../../core/api/invoices.models';
import { Product } from '../../../core/api/master-data.models';
import { creditNoteInput, subtractMoney } from './invoice-detail/credit-note-dialog';
import {
  calculationInput,
  discountMessage,
  invoiceForm,
  lineForm,
  lineFromProduct,
  saveInput,
} from './invoice-editor/invoice-form.model';
import { trimZeros } from '../../../shared/pipes/trim-zeros.pipe';
import { invoiceQueryOf } from './invoice-list/invoice-list';
import { invalidEmails, sendEmailInput, splitEmails } from './invoice-detail/send-email-dialog';
import { fileNameOf, formatBytes } from '../../../core/api/download';
import { DISPLAY_STATUS } from '../../../core/api/invoices.models';

const product: Product = {
  id: 'p1',
  productCode: 'PRD-000001',
  productName: 'Chiavari chair',
  description: 'Gold',
  categoryId: 'c1',
  categoryName: 'Seating',
  productType: 'RENTAL',
  unitOfMeasure: 'Each',
  defaultRate: '4.50',
  taxCategoryId: 't1',
  taxCategoryCode: 'RENTAL',
  taxCategoryName: 'Rental',
  isTaxable: true,
  isActive: true,
  imageUrl: null,
  createdAt: '',
  updatedAt: '',
};

describe('invoice form model', () => {
  it('fills a line from a product and keeps the quantity typed', () => {
    const line = lineForm(lineFromProduct(product, '120'));
    expect(line.getRawValue()).toMatchObject({
      productId: 'p1',
      itemName: 'Chiavari chair',
      quantity: '120',
      unitPrice: '4.50',
      taxCategoryId: 't1',
      productType: 'RENTAL',
    });
    expect(line.valid).toBe(true);
  });

  it('validates quantity, rate and discounts like the API', () => {
    const line = lineForm(lineFromProduct(product));
    line.controls.quantity.setValue('0');
    expect(line.controls.quantity.hasError('quantity')).toBe(true);
    line.controls.quantity.setValue('1.2345');
    expect(line.controls.quantity.hasError('quantity')).toBe(true);
    line.controls.quantity.setValue('2.5');
    expect(line.controls.quantity.valid).toBe(true);

    line.controls.unitPrice.setValue('4.505');
    expect(line.controls.unitPrice.invalid).toBe(true);
    line.controls.unitPrice.setValue('4.5');

    line.controls.discountType.setValue('PERCENT');
    expect(discountMessage(line.errors)).toBe('Enter the discount.');
    line.controls.discountValue.setValue('101');
    expect(discountMessage(line.errors)).toBe('A percentage is at most 100.');
    line.controls.discountValue.setValue('10');
    expect(line.valid).toBe(true);
  });

  it('sends every line field explicitly and drops values of unused discounts', () => {
    const form = invoiceForm();
    form.patchValue({ customerId: 'cust', eventName: '  Gala  ', discountType: 'NONE', discountValue: '5' });
    const line = lineForm({ ...lineFromProduct(product), discountType: 'NONE', discountValue: '3', itemNotes: ' ' });
    form.controls.items.push(line);
    const body = saveInput(form.getRawValue());
    expect(body.eventName).toBe('Gala');
    expect(body.discountValue).toBeNull();
    expect(body.referenceNumber).toBeNull();
    expect(body.items[0]).toEqual({
      productId: 'p1',
      itemName: 'Chiavari chair',
      description: 'Gold',
      productType: 'RENTAL',
      unitOfMeasure: 'Each',
      quantity: '1',
      unitPrice: '4.50',
      discountType: 'NONE',
      discountValue: null,
      taxCategoryId: 't1',
      isTaxable: true,
      itemNotes: null,
    });
  });

  it('only asks for a live calculation when every line is valid', () => {
    const form = invoiceForm();
    form.controls.items.push(lineForm(lineFromProduct(product)));
    expect(calculationInput(form, 'inv1')).toMatchObject({ invoiceId: 'inv1', customerId: null, items: [{ quantity: '1' }] });

    form.controls.items.push(lineForm({ itemName: 'Delivery' })); // no rate, no tax category
    expect(calculationInput(form, null)).toBeNull();

    form.controls.items.removeAt(1);
    form.patchValue({ discountType: 'AMOUNT', discountValue: '' });
    expect(calculationInput(form, null)).toBeNull();
    form.patchValue({ discountValue: '20' });
    expect(calculationInput(form, null)?.discountValue).toBe('20');
  });
});

describe('API field errors on the line grid', () => {
  it('maps items[n].field to the FormArray path', () => {
    expect(controlPath('items[2].quantity')).toBe('items.2.quantity');
    expect(controlPath('customerId')).toBe('customerId');
  });

  it('marks the line control', () => {
    const form = invoiceForm();
    form.controls.items.push(lineForm(lineFromProduct(product)));
    const err = new HttpErrorResponse({
      status: 400,
      error: {
        success: false,
        message: 'Validation failed',
        error: 'VALIDATION_ERROR',
        details: [{ field: 'items[0].discountValue', message: 'discount exceeds the line subtotal' }],
      },
    });
    expect(applyServerErrors(form, err)).toBe('Please correct the highlighted fields.');
    expect(form.controls.items.at(0).controls.discountValue.errors).toEqual({
      server: 'discount exceeds the line subtotal',
    });
  });
});

describe('invoice list query', () => {
  const base = {
    page: 1,
    pageSize: 25,
    sort: { active: 'created', direction: 'desc' as const },
    search: ' ',
    status: '' as const,
    paymentStatus: '' as const,
    dateFrom: '',
    dateTo: '',
  };

  it('defaults to newest first with no filters', () => {
    expect(invoiceQueryOf(base)).toEqual({
      page: 1,
      pageSize: 25,
      sort: '-createdAt',
      search: undefined,
      status: undefined,
      overdue: undefined,
      paymentStatus: undefined,
      dateFrom: undefined,
      dateTo: undefined,
    });
  });

  it('turns the Overdue filter into issued + overdue', () => {
    const q = invoiceQueryOf({ ...base, status: 'OVERDUE', sort: { active: 'due', direction: 'asc' } });
    expect(q).toMatchObject({ status: 'ISSUED', overdue: true, sort: 'dueDate' });
  });
});

describe('credit note dialog helpers', () => {
  const item = { id: 'it1' } as InvoiceItem;

  it('subtracts money exactly', () => {
    expect(subtractMoney('100.10', '0.20')).toBe('99.90');
    expect(subtractMoney('0.05', '0.00')).toBe('0.05');
    expect(subtractMoney('1.00', '2.50')).toBe('-1.50');
  });

  it('sends only the filled lines, as quantity or amount', () => {
    const body = creditNoteInput(' returned ', '', [
      { item, mode: 'quantity', value: '10' },
      { item: { id: 'it2' } as InvoiceItem, mode: 'amount', value: '' },
      { item: { id: 'it3' } as InvoiceItem, mode: 'amount', value: '25.00' },
    ]);
    expect(body).toEqual({
      reason: 'returned',
      issueDate: null,
      lines: [
        { invoiceItemId: 'it1', quantity: '10' },
        { invoiceItemId: 'it3', amount: '25.00' },
      ],
    });
  });

  it('refuses malformed values', () => {
    expect(creditNoteInput('r', '', [{ item, mode: 'quantity', value: '0' }])).toBeNull();
    expect(creditNoteInput('r', '', [{ item, mode: 'amount', value: '1.234' }])).toBeNull();
  });
});

describe('rate display', () => {
  it('drops padding zeros', () => {
    expect(trimZeros('6.5000')).toBe('6.5');
    expect(trimZeros('7.0000')).toBe('7');
    expect(trimZeros('1.2500')).toBe('1.25');
    expect(trimZeros('10')).toBe('10');
  });
});

describe('email dialog helpers', () => {
  it('splits and checks addresses', () => {
    expect(splitEmails(' a@x.com, b@y.com; c@z.com ')).toEqual(['a@x.com', 'b@y.com', 'c@z.com']);
    expect(invalidEmails(['a@x.com', 'nope'])).toEqual(['nope']);
  });

  it('builds the request, or refuses it', () => {
    expect(sendEmailInput('a@x.com', '', '  ', 'INVOICE')).toEqual({ to: ['a@x.com'], cc: undefined, message: null, kind: 'INVOICE' });
    expect(sendEmailInput('a@x.com', 'b@y.com', ' Hi ', null)).toEqual({ to: ['a@x.com'], cc: ['b@y.com'], message: 'Hi' });
    expect(sendEmailInput('', '', '', 'INVOICE')).toBeNull();
    expect(sendEmailInput('a@x.com', 'bad', '', 'INVOICE')).toBeNull();
    expect(sendEmailInput('a@x.co,b@x.co,c@x.co,d@x.co,e@x.co,f@x.co', '', '', 'INVOICE')).toBeNull();
  });
});

describe('downloads', () => {
  it('reads the file name from Content-Disposition', () => {
    expect(fileNameOf(`attachment; filename="PALMO-2026-000001.pdf"; filename*=UTF-8''PALMO-2026-000001.pdf`, 'x.pdf')).toBe('PALMO-2026-000001.pdf');
    expect(fileNameOf(`attachment; filename="Caf_.pdf"; filename*=UTF-8''Caf%C3%A9.pdf`, 'x.pdf')).toBe('Café.pdf');
    expect(fileNameOf('attachment; filename="plain.pdf"', 'x.pdf')).toBe('plain.pdf');
    expect(fileNameOf(null, 'x.pdf')).toBe('x.pdf');
  });

  it('formats sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
  });

  it('has a badge for every display status, including Sent', () => {
    expect(DISPLAY_STATUS.SENT).toEqual({ label: 'Sent', tone: 'info' });
  });
});
