import { ChangeDetectionStrategy, Component, inject, Injectable, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { map, Observable } from 'rxjs';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  /** Red confirm button for destructive actions. */
  danger?: boolean;
  icon?: string;
  /** Shows a required text box (e.g. a cancellation reason); the dialog then returns its text. */
  reasonLabel?: string;
  reasonPlaceholder?: string;
  /** An optional tick box under the reason (e.g. "Email the customer"); see askReasonWithCheck. */
  checkLabel?: string;
  checkHint?: string;
  checked?: boolean;
}

export interface ReasonAndCheck {
  reason: string;
  checked: boolean;
}

@Component({
  selector: 'app-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule],
  template: `
    <div class="confirm">
      <span class="material-icons confirm__icon" [class.is-danger]="data.danger" aria-hidden="true">
        {{ data.icon ?? (data.danger ? 'warning_amber' : 'help_outline') }}
      </span>
      <h2 mat-dialog-title>{{ data.title }}</h2>
      <p>{{ data.message }}</p>
      @if (data.reasonLabel) {
        <label class="confirm__reason">
          <span>{{ data.reasonLabel }} <span class="req">*</span></span>
          <textarea
            rows="3"
            maxlength="500"
            [placeholder]="data.reasonPlaceholder ?? ''"
            [value]="reason()"
            (input)="reason.set($any($event.target).value)"
            cdkFocusInitial
          ></textarea>
        </label>
      }
      @if (data.checkLabel) {
        <label class="confirm__check">
          <input type="checkbox" [checked]="checked()" (change)="checked.set($any($event.target).checked)" />
          <span>
            {{ data.checkLabel }}
            @if (data.checkHint) {
              <small>{{ data.checkHint }}</small>
            }
          </span>
        </label>
      }
      <div class="confirm__actions">
        <button type="button" class="btn-ghost" (click)="ref.close(false)">{{ data.cancelText ?? 'Cancel' }}</button>
        <button
          type="button"
          [class]="data.danger ? 'btn-danger' : 'btn-gold'"
          [disabled]="!!data.reasonLabel && !reason().trim()"
          (click)="ref.close(data.reasonLabel || data.checkLabel ? { reason: reason().trim(), checked: checked() } : true)"
        >
          {{ data.confirmText ?? 'Confirm' }}
        </button>
      </div>
    </div>
  `,
  styles: `
    .confirm { padding: 28px 28px 24px; text-align: center; max-width: 420px; }
    .confirm__icon { font-size: 44px; color: var(--brand-gold); }
    .confirm__icon.is-danger { color: #d9822b; }
    h2 { margin: 8px 0 6px; padding: 0; font-size: 1.25rem; }
    p { color: var(--brand-muted); margin: 0 0 22px; line-height: 1.5; }
    .confirm__actions { display: flex; gap: 12px; justify-content: center; }
    .btn-danger {
      padding: 10px 24px; border: none; border-radius: 999px; background: #c0392b; color: #fff;
      font-family: var(--font-body); font-weight: 500; cursor: pointer;
    }
    .btn-danger:hover { filter: brightness(1.08); }
    .btn-danger[disabled], .btn-gold[disabled] { opacity: 0.5; cursor: not-allowed; }
    .confirm__reason { display: flex; flex-direction: column; gap: 6px; text-align: left; margin: -8px 0 20px; font-size: 0.85rem; font-weight: 500; }
    .confirm__reason .req { color: #c0392b; }
    .confirm__reason textarea {
      width: 100%; padding: 10px 12px; border: 1.5px solid #e4ddcd; border-radius: 10px; resize: vertical;
      font-family: var(--font-body); font-size: 0.94rem; font-weight: 400;
    }
    .confirm__reason textarea:focus { outline: none; border-color: var(--brand-gold); }
    .confirm__check { display: flex; gap: 10px; align-items: flex-start; text-align: left; margin: -6px 0 20px; font-size: 0.9rem; cursor: pointer; }
    .confirm__check input { margin-top: 3px; accent-color: var(--brand-gold); width: 16px; height: 16px; }
    .confirm__check small { display: block; color: var(--brand-muted); font-size: 0.8rem; }
  `,
})
export class ConfirmDialogComponent {
  protected readonly data = inject<ConfirmOptions>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<ConfirmDialogComponent, boolean | ReasonAndCheck>);
  protected readonly reason = signal('');
  protected readonly checked = signal(this.data.checked ?? false);
}

/** `confirm.ask({...}).subscribe(ok => ...)`: a styled replacement for window.confirm. */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly dialog = inject(MatDialog);

  ask(options: ConfirmOptions): Observable<boolean> {
    return this.dialog
      .open<ConfirmDialogComponent, ConfirmOptions, boolean | ReasonAndCheck>(ConfirmDialogComponent, {
        data: options,
        autoFocus: 'dialog',
        restoreFocus: true,
        panelClass: 'pe-confirm-panel',
      })
      .afterClosed()
      .pipe(map((ok) => ok === true));
  }

  /** Like ask(), with the tick box given by checkLabel and no reason: emits whether it was ticked, or null when cancelled. */
  askWithCheck(options: ConfirmOptions & { checkLabel: string }): Observable<{ checked: boolean } | null> {
    return this.dialog
      .open<ConfirmDialogComponent, ConfirmOptions, boolean | ReasonAndCheck>(ConfirmDialogComponent, {
        data: { ...options, reasonLabel: undefined },
        autoFocus: 'dialog',
        restoreFocus: true,
        panelClass: 'pe-confirm-panel',
        width: '460px',
      })
      .afterClosed()
      .pipe(map((r) => (typeof r === 'object' && r ? { checked: r.checked } : null)));
  }

  /** Like ask(), with a required reason box: emits the trimmed reason, or null when cancelled. */
  askReason(options: ConfirmOptions & { reasonLabel: string }): Observable<string | null> {
    return this.askReasonWithCheck(options).pipe(map((r) => r?.reason ?? null));
  }

  /** askReason() plus the tick box given by checkLabel: emits both, or null when cancelled. */
  askReasonWithCheck(options: ConfirmOptions & { reasonLabel: string }): Observable<ReasonAndCheck | null> {
    return this.dialog
      .open<ConfirmDialogComponent, ConfirmOptions, boolean | ReasonAndCheck>(ConfirmDialogComponent, {
        data: options,
        autoFocus: 'first-tabbable',
        restoreFocus: true,
        panelClass: 'pe-confirm-panel',
        width: '460px',
      })
      .afterClosed()
      .pipe(map((r) => (typeof r === 'object' && r?.reason ? r : null)));
  }
}
