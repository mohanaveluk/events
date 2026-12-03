import { AbstractControl, FormGroup } from '@angular/forms';

import { ApiFieldError, describeHttpError } from './api.models';

/**
 * Puts the API's field errors onto the matching controls (as a `server` error with
 * the API's message) and returns the overall message for an alert. Field names that
 * don't match a control are folded into the message so nothing is lost.
 */
export function applyServerErrors(form: FormGroup, err: unknown): string {
  const { message, details } = describeHttpError(err);
  if (!details?.length) return message;

  const unmatched: ApiFieldError[] = [];
  for (const d of details) {
    const control: AbstractControl | null = form.get(controlPath(d.field));
    if (control) {
      control.setErrors({ ...(control.errors ?? {}), server: d.message });
      control.markAsTouched();
    } else {
      unmatched.push(d);
    }
  }
  return unmatched.length
    ? `${message}: ${unmatched.map((d) => d.message).join('; ')}`
    : 'Please correct the highlighted fields.';
}

/** API field path to a form path: `items[2].quantity` -> `items.2.quantity`. */
export const controlPath = (field: string): string => field.replace(/\[(\d+)\]/g, '.$1');

/** Trimmed string, or null when blank: matches how the API clears optional fields. */
export const blankToNull = (v: string | null | undefined): string | null => {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
};

/**
 * After a failed save, brings the first error into view and focuses its field.
 * Runs after the next render so freshly shown messages are found.
 */
export function focusFirstError(root: ParentNode = document): void {
  setTimeout(() => {
    const message = root.querySelector<HTMLElement>('small.err, .ng-invalid.ng-touched:not(form)');
    if (!message) return;
    const field =
      message.matches('input, select, textarea')
        ? message
        : message.closest('.field')?.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea');
    (field ?? message).scrollIntoView({ block: 'center', behavior: 'smooth' });
    field?.focus({ preventScroll: true });
  });
}
