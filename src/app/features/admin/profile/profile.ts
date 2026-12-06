import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ToastrService } from 'ngx-toastr';

import { describeHttpError } from '../../../core/api/api.models';
import { AuthService } from '../../../core/auth/auth.service';
import { matchFields, PASSWORD_POLICY_HINT, strongPassword } from '../../../core/auth/password.validators';

@Component({
  selector: 'app-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './profile.html',
  styleUrls: ['../../auth/auth-form.scss', './profile.scss'],
})
export class ProfileComponent {
  private readonly fb = inject(FormBuilder);
  private readonly toastr = inject(ToastrService);
  protected readonly auth = inject(AuthService);

  protected readonly policy = PASSWORD_POLICY_HINT;
  protected readonly savingProfile = signal(false);
  protected readonly profileError = signal<string | null>(null);
  protected readonly savingPassword = signal(false);
  protected readonly passwordError = signal<string | null>(null);
  protected readonly signingOutAll = signal(false);

  protected readonly profileForm = this.fb.nonNullable.group({
    firstName: ['', [Validators.required, Validators.maxLength(100)]],
    lastName: ['', [Validators.required, Validators.maxLength(100)]],
    mobileNumber: ['', [Validators.pattern(/^\+?[0-9 ().-]{7,20}$/)]],
  });

  protected readonly passwordForm = this.fb.nonNullable.group(
    {
      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, strongPassword]],
      confirm: ['', Validators.required],
    },
    { validators: matchFields('newPassword', 'confirm') },
  );

  constructor() {
    // Keep the form in sync with the signed-in user (e.g. after a session refresh).
    effect(() => {
      const user = this.auth.user();
      if (user && !this.profileForm.dirty) {
        this.profileForm.reset({
          firstName: user.firstName,
          lastName: user.lastName,
          mobileNumber: user.mobileNumber ?? '',
        });
      }
    });
  }

  saveProfile(): void {
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }
    const v = this.profileForm.getRawValue();
    this.savingProfile.set(true);
    this.profileError.set(null);
    this.auth
      .updateProfile({
        firstName: v.firstName.trim(),
        lastName: v.lastName.trim(),
        mobileNumber: v.mobileNumber.trim(),
      })
      .subscribe({
        next: () => {
          this.savingProfile.set(false);
          this.profileForm.markAsPristine();
          this.toastr.success('Your profile was updated.');
        },
        error: (err) => {
          this.savingProfile.set(false);
          this.profileError.set(describeHttpError(err).message);
        },
      });
  }

  changePassword(): void {
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }
    const { currentPassword, newPassword } = this.passwordForm.getRawValue();
    this.savingPassword.set(true);
    this.passwordError.set(null);
    this.auth.changePassword(currentPassword, newPassword).subscribe({
      next: () => {
        this.savingPassword.set(false);
        this.passwordForm.reset();
        this.toastr.success('Password changed. Your other sessions were signed out.');
      },
      error: (err) => {
        this.savingPassword.set(false);
        this.passwordError.set(describeHttpError(err).message);
      },
    });
  }

  signOutEverywhere(): void {
    if (!confirm('Sign out of Palmo Events on every device, including this one?')) return;
    this.signingOutAll.set(true);
    this.auth.logoutEverywhere().subscribe({ error: () => this.signingOutAll.set(false) });
  }
}
