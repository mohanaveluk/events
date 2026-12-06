import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';

import { API_BASE_URL, SKIP_AUTH } from '../api/api.models';
import { AuthService } from '../auth/auth.service';

/** 401 codes that a token refresh can fix. */
const REFRESHABLE = new Set(['TOKEN_EXPIRED', 'UNAUTHORIZED']);

/**
 * For Palmo Events API calls: attaches the Bearer access token and sends cookies.
 * When the API answers 401 because the access token expired, it refreshes once
 * (collapsed across parallel requests by AuthService) and retries the request.
 * If the session can't be refreshed, the user is sent to the login page.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const apiBase = inject(API_BASE_URL);
  if (!req.url.startsWith(apiBase)) return next(req);

  const auth = inject(AuthService);
  if (req.context.get(SKIP_AUTH)) return next(req.clone({ withCredentials: true }));

  const withToken = (r: HttpRequest<unknown>, token: string | null) =>
    r.clone({
      withCredentials: true,
      setHeaders: token ? { Authorization: `Bearer ${token}` } : {},
    });

  const token = auth.getAccessToken();
  return next(withToken(req, token)).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401 || !token) {
        // Not an auth failure, or the request was made without a session: nothing to recover.
        return throwError(() => error);
      }
      const code = error.error?.error as string | undefined;
      if (!code || !REFRESHABLE.has(code)) {
        // SESSION_REVOKED (deactivated, password reset elsewhere, signed out everywhere).
        auth.handleSessionExpired();
        return throwError(() => error);
      }
      return auth.refresh().pipe(
        switchMap((fresh) => {
          if (!fresh) {
            auth.handleSessionExpired();
            return throwError(() => error);
          }
          return next(withToken(req, fresh));
        }),
      );
    }),
  );
};
