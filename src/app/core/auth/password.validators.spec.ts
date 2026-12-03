import { FormControl, FormGroup } from '@angular/forms';

import { matchFields, strongPassword } from './password.validators';

describe('password validators', () => {
  it.each([
    ['', null],
    ['short1A', { weakPassword: true }],
    ['alllowercase123', { weakPassword: true }],
    ['NoDigitsAnywhere', { weakPassword: true }],
    ['GoodPassword123', null],
  ])('strongPassword(%j)', (value, expected) => {
    expect(strongPassword(new FormControl(value))).toEqual(expected);
  });

  it('matchFields flags the confirm field and clears it once they match', () => {
    const group = new FormGroup(
      { password: new FormControl('GoodPassword123'), confirm: new FormControl('Different123A') },
      { validators: matchFields('password', 'confirm') },
    );
    expect(group.hasError('mismatch')).toBe(true);
    expect(group.controls.confirm.hasError('mismatch')).toBe(true);

    group.controls.confirm.setValue('GoodPassword123');
    expect(group.valid).toBe(true);
    expect(group.controls.confirm.errors).toBeNull();
  });
});
