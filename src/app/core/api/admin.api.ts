import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { AdminUser, AuditEntry, AuditFacets, AuditQuery, ReminderPreview, ReminderRun, UserInput, UserQuery, UserUpdate } from './admin.models';
import { API_BASE_URL, ApiResponse, SKIP_ERROR_TOAST } from './api.models';
import { Paged } from './master-data.models';
import { toParams } from './master-data.api';

/** Saves whose errors the caller shows itself (field errors, conflicts). */
const quiet = () => ({ context: new HttpContext().set(SKIP_ERROR_TOAST, true) });
const data = <T>(o: Observable<ApiResponse<T>>) => o.pipe(map((r) => r.data));
const page = <T>(o: Observable<ApiResponse<T[]>>): Observable<Paged<T>> =>
  o.pipe(map((r) => ({ items: r.data, total: r.meta?.total ?? r.data.length, page: r.meta?.page ?? 1, pageSize: r.meta?.pageSize ?? r.data.length })));

/** User administration (ADMIN). */
@Injectable({ providedIn: 'root' })
export class UsersApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/users`;

  list(query: UserQuery): Observable<Paged<AdminUser>> {
    return page(this.http.get<ApiResponse<AdminUser[]>>(this.url, { params: toParams(query) }));
  }

  get(id: string): Observable<AdminUser> {
    return data(this.http.get<ApiResponse<AdminUser>>(`${this.url}/${id}`));
  }

  create(body: UserInput): Observable<AdminUser> {
    return data(this.http.post<ApiResponse<AdminUser>>(this.url, body, quiet()));
  }

  update(id: string, body: UserUpdate): Observable<AdminUser> {
    return data(this.http.put<ApiResponse<AdminUser>>(`${this.url}/${id}`, body, quiet()));
  }

  setStatus(id: string, isActive: boolean): Observable<AdminUser> {
    return data(this.http.patch<ApiResponse<AdminUser>>(`${this.url}/${id}/status`, { isActive }, quiet()));
  }

  unlock(id: string): Observable<AdminUser> {
    return data(this.http.post<ApiResponse<AdminUser>>(`${this.url}/${id}/unlock`, {}, quiet()));
  }

  sendPasswordReset(id: string): Observable<{ emailed: boolean }> {
    return data(this.http.post<ApiResponse<{ emailed: boolean }>>(`${this.url}/${id}/password-reset`, {}, quiet()));
  }
}

/** The audit trail (ADMIN, read-only). */
@Injectable({ providedIn: 'root' })
export class AuditLogsApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/audit-logs`;

  list(query: AuditQuery): Observable<Paged<AuditEntry>> {
    return page(this.http.get<ApiResponse<AuditEntry[]>>(this.url, { params: toParams(query) }));
  }

  get(id: string): Observable<AuditEntry> {
    return data(this.http.get<ApiResponse<AuditEntry>>(`${this.url}/${id}`));
  }

  facets(): Observable<AuditFacets> {
    return data(this.http.get<ApiResponse<AuditFacets>>(`${this.url}/facets`));
  }
}

/** Overdue reminders (ADMIN). */
@Injectable({ providedIn: 'root' })
export class RemindersApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/jobs/overdue-reminders`;

  preview(): Observable<ReminderPreview> {
    return data(this.http.get<ApiResponse<ReminderPreview>>(this.url));
  }

  run(): Observable<ReminderRun> {
    return data(this.http.post<ApiResponse<ReminderRun>>(`${this.url}/run`, {}, quiet()));
  }
}
