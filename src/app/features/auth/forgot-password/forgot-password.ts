import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { describeHttpError } from '../../../core/api/api.models';
import { AuthService } from '../../../core/auth/auth.service';
import { AuthShellComponent } from '../auth-shell/auth-shell';

@Component({
  selector: 'app-forgot-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, AuthShellComponent],
  template: `
    <app-auth-shell heading="Forgot your password?" subheading="We'll email you a link to set a new one.">
      @if (sent(); as message) {
        <div class="form">
          <div class="alert alert--success" role="status">
            <span class="material-icons" aria-hidden="true">mark_email_read</span>
            <span>{{ message }} The link is valid for a limited time. Check your spam folder if it doesn't arrive.</span>
          </div>
          <a class="btn-gold submit" routerLink="/login">Back to sign in</a>
        </div>
      } @else {
        <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          @if (error(); as message) {
            <div class="alert alert--error" role="alert">
              <span class="material-icons" aria-hidden="true">error_outline</span>{{ message }}
            </div>
          }
          <div class="field">
            <label for="email">Email</label>
            <input id="email" type="email" formControlName="email" autocomplete="username" autofocus />
            @if (form.controls.email.touched && form.controls.email.invalid) {
              <small class="err">Enter a valid email address.</small>
            }
          </div>
          <button type="submit" class="btn-gold submit" [disabled]="submitting()">
            {{ submitting() ? 'Sending…' : 'Send reset link' }}
            <span class="material-icons" aria-hidden="true">send</span>
          </button>
          <p class="footer-note"><a class="link" routerLink="/login">Back to sign in</a></p>
        </form>
      }
    </app-auth-shell>
  `,
  styleUrl: '../auth-form.scss',
})
export class ForgotPasswordComponent {
  private readonly auth = inject(AuthService);

  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly sent = signal<string | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
  });

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    this.auth.forgotPassword(this.form.getRawValue().email.trim().toLowerCase()).subscribe({
      next: (message) => this.sent.set(message),
      error: (err) => {
        this.submitting.set(false);
        this.error.set(describeHttpError(err).message);
      },
    });
  }
}
