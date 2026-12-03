import { ChangeDetectionStrategy, Component, inject, Injectable } from '@angular/core';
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
      <div class="confirm__actions">
        <button type="button" class="btn-ghost" (click)="ref.close(false)">{{ data.cancelText ?? 'Cancel' }}</button>
        <button
          type="button"
          [class]="data.danger ? 'btn-danger' : 'btn-gold'"
          (click)="ref.close(true)"
          cdkFocusInitial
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
  `,
})
export class ConfirmDialogComponent {
  protected readonly data = inject<ConfirmOptions>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<ConfirmDialogComponent, boolean>);
}

/** `confirm.ask({...}).subscribe(ok => ...)`: a styled replacement for window.confirm. */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly dialog = inject(MatDialog);

  ask(options: ConfirmOptions): Observable<boolean> {
    return this.dialog
      .open<ConfirmDialogComponent, ConfirmOptions, boolean>(ConfirmDialogComponent, {
        data: options,
        autoFocus: 'dialog',
        restoreFocus: true,
        panelClass: 'pe-confirm-panel',
      })
      .afterClosed()
      .pipe(map((ok) => ok === true));
  }
}
