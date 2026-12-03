import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { ApiFieldError, describeHttpError } from '../../../core/api/api.models';
import { AuthService } from '../../../core/auth/auth.service';
import { matchFields, PASSWORD_POLICY_HINT, strongPassword } from '../../../core/auth/password.validators';
import { AuthShellComponent } from '../auth-shell/auth-shell';

/**
 * Self-service access request. The API creates an inactive USER account that an
 * administrator must activate before it can sign in.
 */
@Component({
  selector: 'app-register',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, AuthShellComponent],
  templateUrl: './register.html',
  styleUrl: '../auth-form.scss',
})
export class RegisterComponent {
  private readonly auth = inject(AuthService);

  protected readonly policy = PASSWORD_POLICY_HINT;
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly fieldErrors = signal<ApiFieldError[]>([]);
  protected readonly done = signal<string | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group(
    {
      firstName: ['', [Validators.required, Validators.maxLength(100)]],
      lastName: ['', [Validators.required, Validators.maxLength(100)]],
      email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
      mobileNumber: ['', [Validators.pattern(/^\+?[0-9 ().-]{7,20}$/)]],
      password: ['', [Validators.required, strongPassword]],
      confirm: ['', Validators.required],
    },
    { validators: matchFields('password', 'confirm') },
  );

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { confirm: _confirm, mobileNumber, ...rest } = this.form.getRawValue();
    this.submitting.set(true);
    this.error.set(null);
    this.fieldErrors.set([]);
    this.auth
      .register({
        ...rest,
        firstName: rest.firstName.trim(),
        lastName: rest.lastName.trim(),
        email: rest.email.trim().toLowerCase(),
        ...(mobileNumber.trim() ? { mobileNumber: mobileNumber.trim() } : {}),
      })
      .subscribe({
        next: (message) => this.done.set(message),
        error: (err) => {
          const { message, details } = describeHttpError(err);
          this.submitting.set(false);
          this.error.set(message);
          this.fieldErrors.set(details ?? []);
        },
      });
  }
}
