import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { UsersApi } from '../../../core/api/admin.api';
import { AdminUser } from '../../../core/api/admin.models';
import { applyServerErrors, blankToNull } from '../../../core/api/form-errors';
import { RoleCode } from '../../../core/auth/auth.models';
import { PASSWORD_POLICY_HINT, strongPassword } from '../../../core/auth/password.validators';

const PHONE = /^\+?[0-9 ().-]{7,20}$/;

/** Creates a user (with a first password) or edits one's name, phone and role. Closes with the saved user. */
@Component({
  selector: 'app-user-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, ReactiveFormsModule],
  styleUrls: ['../back-office.scss'],
  template: `
    <form class="ud" [formGroup]="form" (ngSubmit)="save()" novalidate>
      <h2 mat-dialog-title>{{ user ? 'Edit ' + user.firstName + ' ' + user.lastName : 'New user' }}</h2>
      @if (!user) {
        <p class="muted">They sign in with this email and password. Share the password privately, or send a reset link afterwards.</p>
      }

      @if (error(); as message) {
        <div class="alert alert--error" role="alert">
          <span class="material-icons" aria-hidden="true">error_outline</span>{{ message }}
        </div>
      }

      <div class="form-grid">
        <div class="field">
          <label for="ud-first">First name <span class="req">*</span></label>
          <input id="ud-first" formControlName="firstName" maxlength="100" autocomplete="off" />
          @if (invalid('firstName')) { <small class="err">{{ message('firstName', 'First name is required.') }}</small> }
        </div>
        <div class="field">
          <label for="ud-last">Last name <span class="req">*</span></label>
          <input id="ud-last" formControlName="lastName" maxlength="100" autocomplete="off" />
          @if (invalid('lastName')) { <small class="err">{{ message('lastName', 'Last name is required.') }}</small> }
        </div>
        <div class="field">
          <label for="ud-email">Email @if (!user) { <span class="req">*</span> }</label>
          <input id="ud-email" type="email" formControlName="email" maxlength="255" autocomplete="off" [readonly]="!!user" />
          @if (invalid('email')) { <small class="err">{{ message('email', 'Enter a valid email address.') }}</small> }
        </div>
        <div class="field">
          <label for="ud-mobile">Mobile number</label>
          <input id="ud-mobile" type="tel" formControlName="mobileNumber" autocomplete="off" />
          @if (invalid('mobileNumber')) { <small class="err">{{ message('mobileNumber', 'Enter a valid phone number.') }}</small> }
        </div>
        <div class="field">
          <label for="ud-role">Role <span class="req">*</span></label>
          <select id="ud-role" formControlName="role">
            <option value="USER">User: invoices, customers and products</option>
            <option value="ADMIN">Administrator: everything</option>
          </select>
          @if (invalid('role')) { <small class="err">{{ message('role', 'Choose a role.') }}</small> }
        </div>
        @if (!user) {
          <div class="field">
            <label for="ud-password">Password <span class="req">*</span></label>
            <input id="ud-password" type="password" formControlName="password" autocomplete="new-password" />
            <small class="muted">{{ hint }}</small>
            @if (invalid('password')) { <small class="err">{{ message('password', 'The password does not meet the policy.') }}</small> }
          </div>
          <label class="check span-2">
            <input type="checkbox" formControlName="isActive" />
            <span>Active: can sign in now</span>
          </label>
        }
      </div>

      <div class="ud__actions">
        <button type="button" class="btn-ghost" (click)="ref.close()">Cancel</button>
        <button type="submit" class="btn-gold" [disabled]="saving()">{{ saving() ? 'Saving…' : user ? 'Save changes' : 'Create user' }}</button>
      </div>
    </form>
  `,
  styles: `
    .ud { padding: 24px; width: min(640px, 94vw); }
    h2 { margin: 0 0 4px; padding: 0; font-size: 1.2rem; }
    p.muted { margin: 0 0 16px; color: var(--brand-muted); font-size: 0.88rem; }
    small.muted { color: var(--brand-muted); font-size: 0.78rem; }
    .check { display: flex; gap: 8px; align-items: center; font-size: 0.9rem; cursor: pointer; }
    .check input { accent-color: var(--brand-gold); }
    .ud__actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
  `,
})
export class UserDialogComponent {
  protected readonly user = inject<AdminUser | null>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<UserDialogComponent, AdminUser>);
  private readonly api = inject(UsersApi);
  protected readonly hint = PASSWORD_POLICY_HINT;
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    firstName: [this.user?.firstName ?? '', [Validators.required, Validators.maxLength(100)]],
    lastName: [this.user?.lastName ?? '', [Validators.required, Validators.maxLength(100)]],
    email: [this.user?.email ?? '', this.user ? [] : [Validators.required, Validators.email]],
    mobileNumber: [this.user?.mobileNumber ?? '', [Validators.pattern(PHONE)]],
    role: [this.user?.role ?? RoleCode.USER, [Validators.required]],
    password: ['', this.user ? [] : [Validators.required, strongPassword]],
    isActive: [true],
  });

  protected invalid(name: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  protected message(name: keyof typeof this.form.controls, fallback: string): string {
    return (this.form.controls[name].errors?.['server'] as string | undefined) ?? fallback;
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const mobile = blankToNull(v.mobileNumber);
    const base = { firstName: v.firstName.trim(), lastName: v.lastName.trim(), role: v.role };
    const req = this.user
      ? this.api.update(this.user.id, { ...base, mobileNumber: mobile })
      : this.api.create({ ...base, email: v.email.trim(), password: v.password, isActive: v.isActive, ...(mobile ? { mobileNumber: mobile } : {}) });

    this.saving.set(true);
    this.error.set(null);
    req.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err) => {
        this.saving.set(false);
        this.error.set(applyServerErrors(this.form, err));
      },
    });
  }
}
