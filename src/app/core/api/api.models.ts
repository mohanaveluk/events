import { HttpContextToken, HttpErrorResponse } from '@angular/common/http';
import { InjectionToken } from '@angular/core';

import { environment } from '../../../environments/environment';

/** Base URL of the Palmo Events API (no trailing slash). */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => environment.apiBaseUrl.replace(/\/+$/, ''),
});

/** Request is made without an Authorization header and is not retried after a refresh. */
export const SKIP_AUTH = new HttpContextToken<boolean>(() => false);

/** Errors from this request are handled by the caller; no global toast. */
export const SKIP_ERROR_TOAST = new HttpContextToken<boolean>(() => false);

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Success envelope returned by every API endpoint. */
export interface ApiResponse<T> {
  success: true;
  message: string;
  data: T;
  meta?: PageMeta;
}

export interface ApiFieldError {
  field: string;
  message: string;
}

/** Error envelope returned by the API. */
export interface ApiErrorBody {
  success: false;
  message: string;
  error: string;
  details?: ApiFieldError[];
  requestId?: string;
}

/** Extracts a user-facing message (and machine code) from any HTTP failure. */
export function describeHttpError(err: unknown): { message: string; code?: string; details?: ApiFieldError[] } {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) {
      return { message: 'Cannot reach the server. Check your connection and try again.', code: 'NETWORK' };
    }
    const body = err.error as Partial<ApiErrorBody> | null;
    if (body && typeof body === 'object' && typeof body.message === 'string') {
      return { message: body.message, code: body.error, details: body.details };
    }
    return { message: err.message || 'Request failed', code: `HTTP_${err.status}` };
  }
  return { message: 'Something went wrong. Please try again.' };
}
