import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';

import { describeHttpError } from '../../../core/api/api.models';
import { AuthService } from '../../../core/auth/auth.service';
import { matchFields, PASSWORD_POLICY_HINT, strongPassword } from '../../../core/auth/password.validators';
import { AuthShellComponent } from '../auth-shell/auth-shell';

@Component({
  selector: 'app-reset-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, AuthShellComponent],
  template: `
    <app-auth-shell heading="Set a new password" subheading="This signs you out on every other device.">
      @if (!token()) {
        <div class="form">
          <div class="alert alert--error" role="alert">
            <span class="material-icons" aria-hidden="true">link_off</span>
            This reset link is incomplete. Please use the link from your email, or request a new one.
          </div>
          <a class="btn-gold submit" routerLink="/forgot-password">Request a new link</a>
        </div>
      } @else {
        <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          @if (error(); as message) {
            <div class="alert alert--error" role="alert">
              <span class="material-icons" aria-hidden="true">error_outline</span>
              <span>{{ message }}
                @if (expired()) { <a class="link" routerLink="/forgot-password">Request a new link</a> }
              </span>
            </div>
          }
          <div class="field">
            <label for="newPassword">New password</label>
            <input id="newPassword" type="password" formControlName="newPassword" autocomplete="new-password" autofocus />
            <small [class]="form.controls.newPassword.touched && form.controls.newPassword.invalid ? 'err' : 'hint'">
              {{ policy }}
            </small>
          </div>
          <div class="field">
            <label for="confirm">Confirm new password</label>
            <input id="confirm" type="password" formControlName="confirm" autocomplete="new-password" />
            @if (form.controls.confirm.touched && form.controls.confirm.hasError('mismatch')) {
              <small class="err">Passwords don't match.</small>
            }
          </div>
          <button type="submit" class="btn-gold submit" [disabled]="submitting()">
            {{ submitting() ? 'Saving…' : 'Set password' }}
            <span class="material-icons" aria-hidden="true">lock_reset</span>
          </button>
        </form>
      }
    </app-auth-shell>
  `,
  styleUrl: '../auth-form.scss',
})
export class ResetPasswordComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toastr = inject(ToastrService);

  /** `?token=` from the emailed link. */
  readonly token = input<string>();

  protected readonly policy = PASSWORD_POLICY_HINT;
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly expired = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group(
    {
      newPassword: ['', [Validators.required, strongPassword]],
      confirm: ['', Validators.required],
    },
    { validators: matchFields('newPassword', 'confirm') },
  );

  submit(): void {
    const token = this.token();
    if (!token || this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    this.auth.resetPassword(token, this.form.getRawValue().newPassword).subscribe({
      next: (message) => {
        this.toastr.success(message, 'Password updated');
        void this.router.navigate(['/login']);
      },
      error: (err) => {
        const { message, code } = describeHttpError(err);
        this.submitting.set(false);
        this.error.set(message);
        this.expired.set(code === 'INVALID_RESET_TOKEN');
      },
    });
  }
}
