import { HttpClient, HttpContext, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { API_BASE_URL, ApiResponse, SKIP_ERROR_TOAST } from './api.models';
import { toParams } from './master-data.api';
import { Dashboard, ReportCatalogue, ReportQuery, ReportResult } from './reports.models';

const data = <T>(o: Observable<ApiResponse<T>>) => o.pipe(map((r) => r.data));

/** Financial reports and the finance dashboard (ADMIN). */
@Injectable({ providedIn: 'root' })
export class ReportsApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/reports`;

  catalogue(): Observable<ReportCatalogue> {
    return data(this.http.get<ApiResponse<ReportCatalogue>>(this.url));
  }

  dashboard(query: { from: string; to: string }): Observable<Dashboard> {
    return data(this.http.get<ApiResponse<Dashboard>>(`${this.url}/dashboard`, { params: toParams(query) }));
  }

  run(name: string, query: ReportQuery): Observable<ReportResult> {
    return data(this.http.get<ApiResponse<ReportResult>>(`${this.url}/${name}`, { params: toParams(query) }));
  }

  /** Every row as XLSX or CSV; errors are shown by the caller. */
  export(name: string, query: ReportQuery, format: 'xlsx' | 'csv'): Observable<HttpResponse<Blob>> {
    const { page: _page, pageSize: _size, ...rest } = query;
    return this.http.get(`${this.url}/${name}/export`, {
      context: new HttpContext().set(SKIP_ERROR_TOAST, true),
      params: toParams({ ...rest, format }),
      observe: 'response',
      responseType: 'blob',
    });
  }
}
