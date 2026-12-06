import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ToastrService } from 'ngx-toastr';

import { describeBlobError, saveFile } from '../../../../core/api/download';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { CompanySnapshot, DISPLAY_STATUS } from '../../../../core/api/invoices.models';
import { InvoicesApi } from '../../../../core/api/invoices.api';
import { CompanySettingsApi } from '../../../../core/api/master-data.api';
import { DayjsDatePipe } from '../../../../shared/pipes/dayjs-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TrimZerosPipe } from '../../../../shared/pipes/trim-zeros.pipe';

/**
 * The invoice as the customer will see it, ready to print or save as PDF from the
 * browser. Issued invoices show the company details frozen at issue; drafts show the
 * current company settings. (Generated PDFs arrive with document storage.)
 */
@Component({
  selector: 'app-invoice-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, NgTemplateOutlet, MoneyPipe, DayjsDatePipe, TrimZerosPipe],
  templateUrl: './invoice-preview.html',
  styleUrls: ['../../back-office.scss', '../invoices.scss', './invoice-preview.scss'],
})
export class InvoicePreviewComponent {
  private readonly api = inject(InvoicesApi);
  private readonly settingsApi = inject(CompanySettingsApi);
  private readonly toastr = inject(ToastrService);
  protected readonly downloading = signal(false);

  readonly id = input.required<string>();

  protected readonly badge = DISPLAY_STATUS;

  protected readonly invoice = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.get(params),
  });

  private readonly liveCompany = rxResource({
    params: () => {
      const inv = this.invoice.value();
      return inv && !inv.companySnapshot ? inv.id : undefined;
    },
    stream: () => this.settingsApi.get(),
  });

  protected readonly company = computed<CompanySnapshot | null>(() => {
    const inv = this.invoice.value();
    if (!inv) return null;
    if (inv.companySnapshot) return inv.companySnapshot;
    const s = this.liveCompany.value();
    return s ? { ...s } : null;
  });

  protected readonly companyAddress = computed(() => {
    const c = this.company();
    if (!c) return '';
    const cityLine = [c.city, [c.state, c.postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    return [c.addressLine1, c.addressLine2, cityLine].filter(Boolean).join('\n');
  });

  protected readonly billToAddress = computed(() => {
    const i = this.invoice.value();
    if (!i) return '';
    const cityLine = [i.billToCity, [i.billToState, i.billToPostalCode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    return [i.billToAddressLine1, i.billToAddressLine2, cityLine].filter(Boolean).join('\n');
  });

  /** Stamp across the page for anything that is not a live issued invoice. */
  protected readonly watermark = computed(() => {
    const s = this.invoice.value()?.status;
    return s === 'DRAFT' ? 'Draft' : s === 'CANCELLED' ? 'Cancelled' : s === 'VOID' ? 'Void' : null;
  });

  protected readonly items = computed(() => (this.invoice.value()?.items ?? []).filter((i) => i.productType !== 'CHARGE'));
  protected readonly charges = computed(() => (this.invoice.value()?.items ?? []).filter((i) => i.productType === 'CHARGE'));

  print(): void {
    window.print();
  }

  /** The same PDF the customer receives by email (drawn by the API). */
  downloadPdf(id: string, number: string | null): void {
    this.downloading.set(true);
    this.api.pdf(id).subscribe({
      next: (res) => {
        this.downloading.set(false);
        saveFile(res, `${number ?? 'draft-invoice'}.pdf`);
      },
      error: async (err) => {
        this.downloading.set(false);
        this.toastr.error(await describeBlobError(err));
      },
    });
  }
}
