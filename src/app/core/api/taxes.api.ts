import { HttpClient, HttpContext, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { API_BASE_URL, ApiResponse, SKIP_ERROR_TOAST } from './api.models';
import { toParams } from './master-data.api';
import { TaxJurisdiction, TaxJurisdictionInput, TaxRate, TaxRateInput, TaxReport, TaxReportQuery } from './taxes.models';

/** Saves and downloads whose errors the caller shows itself. */
const quiet = () => ({ context: new HttpContext().set(SKIP_ERROR_TOAST, true) });
const data = <T>(o: Observable<ApiResponse<T>>) => o.pipe(map((r) => r.data));

@Injectable({ providedIn: 'root' })
export class TaxJurisdictionsApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/tax-jurisdictions`;

  list(includeInactive = true): Observable<TaxJurisdiction[]> {
    return data(this.http.get<ApiResponse<TaxJurisdiction[]>>(this.url, { params: toParams({ includeInactive }) }));
  }

  create(body: TaxJurisdictionInput): Observable<TaxJurisdiction> {
    return data(this.http.post<ApiResponse<TaxJurisdiction>>(this.url, body, quiet()));
  }

  update(id: string, body: Partial<TaxJurisdictionInput>): Observable<TaxJurisdiction> {
    return data(this.http.put<ApiResponse<TaxJurisdiction>>(`${this.url}/${id}`, body, quiet()));
  }

  setStatus(id: string, isActive: boolean): Observable<TaxJurisdiction> {
    return data(this.http.patch<ApiResponse<TaxJurisdiction>>(`${this.url}/${id}/status`, { isActive }));
  }

  remove(id: string): Observable<void> {
    return data(this.http.delete<ApiResponse<void>>(`${this.url}/${id}`));
  }
}

@Injectable({ providedIn: 'root' })
export class TaxRatesApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/tax-rates`;

  list(includeInactive = true): Observable<TaxRate[]> {
    return data(this.http.get<ApiResponse<TaxRate[]>>(this.url, { params: toParams({ includeInactive }) }));
  }

  create(body: TaxRateInput): Observable<TaxRate> {
    return data(this.http.post<ApiResponse<TaxRate>>(this.url, body, quiet()));
  }

  update(id: string, body: Partial<Omit<TaxRateInput, 'jurisdictionId'>>): Observable<TaxRate> {
    return data(this.http.put<ApiResponse<TaxRate>>(`${this.url}/${id}`, body, quiet()));
  }

  setStatus(id: string, isActive: boolean): Observable<TaxRate> {
    return data(this.http.patch<ApiResponse<TaxRate>>(`${this.url}/${id}/status`, { isActive }));
  }

  remove(id: string): Observable<void> {
    return data(this.http.delete<ApiResponse<void>>(`${this.url}/${id}`));
  }
}

@Injectable({ providedIn: 'root' })
export class TaxReportsApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/tax-reports`;

  get(query: TaxReportQuery): Observable<TaxReport> {
    return data(this.http.get<ApiResponse<TaxReport>>(this.url, { params: toParams(query) }));
  }

  /** XLSX with every table, or one table as CSV. */
  export(query: TaxReportQuery, format: 'xlsx' | 'csv', sheet?: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.url}/export`, {
      ...quiet(),
      params: toParams({ ...query, format, sheet }),
      observe: 'response',
      responseType: 'blob',
    });
  }
}
