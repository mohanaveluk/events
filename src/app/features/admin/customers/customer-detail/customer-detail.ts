import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { filter, switchMap } from 'rxjs';

import { AuthService } from '../../../../core/auth/auth.service';
import { CustomersApi } from '../../../../core/api/master-data.api';
import { Customer } from '../../../../core/api/master-data.models';
import { ConfirmService } from '../../../../shared/components/confirm-dialog/confirm-dialog';

@Component({
  selector: 'app-customer-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe],
  templateUrl: './customer-detail.html',
  styleUrls: ['../../back-office.scss'],
})
export class CustomerDetailComponent {
  private readonly api = inject(CustomersApi);
  private readonly confirm = inject(ConfirmService);
  private readonly toastr = inject(ToastrService);
  protected readonly auth = inject(AuthService);

  readonly id = input.required<string>();

  protected readonly customer = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.get(params),
  });

  protected readonly busy = signal(false);

  protected readonly address = computed(() => {
    const c = this.customer.value();
    if (!c) return '';
    const cityLine = [c.city, [c.state, c.postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    return [c.billingAddressLine1, c.billingAddressLine2, cityLine, c.country].filter(Boolean).join('\n');
  });

  toggleStatus(c: Customer): void {
    const activate = !c.isActive;
    this.confirm
      .ask({
        title: activate ? 'Reactivate customer?' : 'Deactivate customer?',
        message: activate
          ? `${c.displayName} will be available again when creating invoices.`
          : `${c.displayName} will no longer be offered on new invoices. Existing invoices are not affected.`,
        confirmText: activate ? 'Reactivate' : 'Deactivate',
        danger: !activate,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.busy.set(true);
          return this.api.setStatus(c.id, activate);
        }),
      )
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.customer.set(updated);
          this.toastr.success(activate ? 'Customer reactivated.' : 'Customer deactivated.');
        },
        error: () => this.busy.set(false),
      });
  }
}
