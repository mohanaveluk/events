import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { API_BASE_URL, ApiResponse, SKIP_ERROR_TOAST } from './api.models';
import {
  CalculateInvoiceInput,
  CalculationPreview,
  CreateCreditNoteInput,
  CreditNote,
  InvoiceDetail,
  InvoiceHistory,
  InvoiceQuery,
  InvoiceSummary,
  SaveInvoiceInput,
  UpdateInvoiceInput,
} from './invoices.models';
import { toParams } from './master-data.api';
import { Paged } from './master-data.models';

/** The caller shows these errors itself (field errors, conflicts), so no global toast. */
const quiet = () => ({ context: new HttpContext().set(SKIP_ERROR_TOAST, true) });
const data = <T>(o: Observable<ApiResponse<T>>) => o.pipe(map((r) => r.data));

@Injectable({ providedIn: 'root' })
export class InvoicesApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/invoices`;

  list(query: InvoiceQuery): Observable<Paged<InvoiceSummary>> {
    return this.http.get<ApiResponse<InvoiceSummary[]>>(this.url, { params: toParams(query) }).pipe(
      map((r) => ({
        items: r.data,
        total: r.meta?.total ?? r.data.length,
        page: r.meta?.page ?? 1,
        pageSize: r.meta?.pageSize ?? r.data.length,
      })),
    );
  }

  get(id: string): Observable<InvoiceDetail> {
    return data(this.http.get<ApiResponse<InvoiceDetail>>(`${this.url}/${id}`));
  }

  /** Live totals for the editor. Errors come back as field details for the grid. */
  calculate(body: CalculateInvoiceInput): Observable<CalculationPreview> {
    return data(this.http.post<ApiResponse<CalculationPreview>>(`${this.url}/calculate`, body, quiet()));
  }

  create(body: SaveInvoiceInput): Observable<InvoiceDetail> {
    return data(this.http.post<ApiResponse<InvoiceDetail>>(this.url, body, quiet()));
  }

  update(id: string, body: UpdateInvoiceInput): Observable<InvoiceDetail> {
    return data(this.http.put<ApiResponse<InvoiceDetail>>(`${this.url}/${id}`, body, quiet()));
  }

  remove(id: string): Observable<void> {
    return data(this.http.delete<ApiResponse<void>>(`${this.url}/${id}`));
  }

  issue(id: string): Observable<InvoiceDetail> {
    return data(this.http.post<ApiResponse<InvoiceDetail>>(`${this.url}/${id}/issue`, {}, quiet()));
  }

  duplicate(id: string): Observable<InvoiceDetail> {
    return data(this.http.post<ApiResponse<InvoiceDetail>>(`${this.url}/${id}/duplicate`, {}));
  }

  cancel(id: string, reason: string): Observable<InvoiceDetail> {
    return data(this.http.post<ApiResponse<InvoiceDetail>>(`${this.url}/${id}/cancel`, { reason }));
  }

  revise(id: string, reason: string): Observable<InvoiceDetail> {
    return data(this.http.post<ApiResponse<InvoiceDetail>>(`${this.url}/${id}/revise`, { reason }));
  }

  createCreditNote(id: string, body: CreateCreditNoteInput): Observable<CreditNote> {
    return data(this.http.post<ApiResponse<CreditNote>>(`${this.url}/${id}/credit-notes`, body, quiet()));
  }

  history(id: string): Observable<InvoiceHistory> {
    return data(this.http.get<ApiResponse<InvoiceHistory>>(`${this.url}/${id}/history`));
  }
}
