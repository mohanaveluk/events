import { HttpClient, HttpContext, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { API_BASE_URL, ApiResponse, SKIP_ERROR_TOAST } from './api.models';
import { EmailLog, SendEmailInput } from './invoices.models';
import { toParams } from './master-data.api';
import { Paged } from './master-data.models';
import {
  AdjustAction,
  Payment,
  PaymentQuery,
  RecordPaymentInput,
  RefundInput,
  Transaction,
  TransactionDetail,
  TransactionHistoryEntry,
  TransactionQuery,
} from './payments.models';

/** The caller shows these errors itself, so no global toast. */
const quiet = () => ({ context: new HttpContext().set(SKIP_ERROR_TOAST, true) });
const data = <T>(o: Observable<ApiResponse<T>>) => o.pipe(map((r) => r.data));
const paged = <T>(o: Observable<ApiResponse<T[]>>): Observable<Paged<T>> =>
  o.pipe(
    map((r) => ({
      items: r.data,
      total: r.meta?.total ?? r.data.length,
      page: r.meta?.page ?? 1,
      pageSize: r.meta?.pageSize ?? r.data.length,
    })),
  );

/** Payments, refunds and receipts (ADMIN). Actions return the whole response: its message says whether an email went out. */
@Injectable({ providedIn: 'root' })
export class PaymentsApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private readonly url = `${this.base}/payments`;

  list(query: PaymentQuery): Observable<Paged<Payment>> {
    return paged(this.http.get<ApiResponse<Payment[]>>(this.url, { params: toParams(query) }));
  }

  get(id: string): Observable<Payment> {
    return data(this.http.get<ApiResponse<Payment>>(`${this.url}/${id}`));
  }

  forInvoice(invoiceId: string): Observable<Payment[]> {
    return data(this.http.get<ApiResponse<Payment[]>>(`${this.base}/invoices/${invoiceId}/payments`));
  }

  record(body: RecordPaymentInput): Observable<ApiResponse<Payment>> {
    return this.http.post<ApiResponse<Payment>>(this.url, body, quiet());
  }

  adjust(id: string, action: AdjustAction, reason: string | null, notifyCustomer = false): Observable<ApiResponse<Payment>> {
    return this.http.post<ApiResponse<Payment>>(`${this.url}/${id}/adjust`, { action, reason, notifyCustomer }, quiet());
  }

  refund(id: string, body: RefundInput): Observable<ApiResponse<Payment>> {
    return this.http.post<ApiResponse<Payment>>(`${this.url}/${id}/refund`, body, quiet());
  }

  receipt(id: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.url}/${id}/receipt`, { ...quiet(), observe: 'response', responseType: 'blob' });
  }

  sendReceipt(id: string, body: SendEmailInput): Observable<ApiResponse<EmailLog>> {
    return this.http.post<ApiResponse<EmailLog>>(`${this.url}/${id}/send-receipt`, body, quiet());
  }
}

/** Customer orders (ADMIN): list, detail, history, close and reopen. */
@Injectable({ providedIn: 'root' })
export class TransactionsApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/transactions`;

  list(query: TransactionQuery): Observable<Paged<Transaction>> {
    return paged(this.http.get<ApiResponse<Transaction[]>>(this.url, { params: toParams(query) }));
  }

  get(id: string): Observable<TransactionDetail> {
    return data(this.http.get<ApiResponse<TransactionDetail>>(`${this.url}/${id}`));
  }

  history(id: string): Observable<TransactionHistoryEntry[]> {
    return data(this.http.get<ApiResponse<TransactionHistoryEntry[]>>(`${this.url}/${id}/history`));
  }

  close(id: string, notes: string | null, notifyCustomer: boolean): Observable<ApiResponse<TransactionDetail>> {
    return this.http.post<ApiResponse<TransactionDetail>>(
      `${this.url}/${id}/close`,
      { checksCompleted: true, notes, notifyCustomer },
      quiet(),
    );
  }

  reopen(id: string, reason: string): Observable<ApiResponse<TransactionDetail>> {
    return this.http.post<ApiResponse<TransactionDetail>>(`${this.url}/${id}/reopen`, { reason }, quiet());
  }
}
