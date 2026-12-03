import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Same policy as the API: 10–128 chars, upper + lower case letter and a digit. */
export const PASSWORD_POLICY_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$/;
export const PASSWORD_POLICY_HINT =
  'At least 10 characters, with an uppercase letter, a lowercase letter and a number.';

export const strongPassword: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = control.value as string | null;
  if (!value) return null; // let `required` report emptiness
  return PASSWORD_POLICY_REGEX.test(value) ? null : { weakPassword: true };
};

/** Group validator: `confirmKey` must equal `passwordKey`. Sets the error on the confirm control. */
export const matchFields =
  (passwordKey: string, confirmKey: string): ValidatorFn =>
  (group: AbstractControl): ValidationErrors | null => {
    const password = group.get(passwordKey);
    const confirm = group.get(confirmKey);
    if (!password || !confirm) return null;
    const mismatch = !!confirm.value && password.value !== confirm.value;
    const others = { ...(confirm.errors ?? {}) };
    delete others['mismatch'];
    confirm.setErrors(mismatch ? { ...others, mismatch: true } : Object.keys(others).length ? others : null);
    return mismatch ? { mismatch: true } : null;
  };
