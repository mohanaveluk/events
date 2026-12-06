import { HttpClient, HttpContext } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, finalize, firstValueFrom, map, Observable, of, shareReplay, tap } from 'rxjs';

import { API_BASE_URL, ApiResponse, SKIP_AUTH, SKIP_ERROR_TOAST } from '../api/api.models';
import { AuthSession, AuthUser, RegisterRequest, RoleCode, UpdateProfileRequest } from './auth.models';

/**
 * Client-side session for the back office.
 *
 * - The access token lives **only in memory** (never localStorage), so injected
 *   scripts can't lift a long-lived credential.
 * - The refresh token is an HttpOnly cookie the browser sends to /auth/refresh;
 *   JavaScript never sees it. A page reload restores the session by calling refresh.
 * - Concurrent refreshes are collapsed into one request (the API rotates refresh
 *   tokens, so two parallel refreshes would otherwise look like token theft).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly api = inject(API_BASE_URL);

  private readonly _user = signal<AuthUser | null>(null);
  private accessToken: string | null = null;
  private refreshInFlight: Observable<string | null> | null = null;

  readonly user = this._user.asReadonly();
  readonly isAuthenticated = computed(() => this._user() !== null);
  readonly role = computed(() => this._user()?.role ?? null);
  readonly isAdmin = computed(() => this._user()?.role === RoleCode.ADMIN);
  readonly displayName = computed(() => {
    const u = this._user();
    return u ? `${u.firstName} ${u.lastName}`.trim() : '';
  });
  readonly initials = computed(() => {
    const u = this._user();
    return u ? `${u.firstName.charAt(0)}${u.lastName.charAt(0)}`.toUpperCase() : '';
  });

  /** Current access token for the auth interceptor. */
  getAccessToken(): string | null {
    return this.accessToken;
  }

  hasRole(...roles: RoleCode[]): boolean {
    const role = this._user()?.role;
    return !!role && roles.includes(role);
  }

  login(email: string, password: string): Observable<AuthUser> {
    return this.http
      .post<ApiResponse<AuthSession>>(
        `${this.api}/auth/login`,
        { email, password },
        { withCredentials: true, context: this.quietContext() },
      )
      .pipe(map((res) => this.startSession(res.data)));
  }

  /**
   * Ensures a usable session, restoring it from the refresh cookie after a reload.
   * Resolves `true` when signed in. Never throws.
   */
  async ensureSession(): Promise<boolean> {
    if (this.accessToken && this._user()) return true;
    const token = await firstValueFrom(this.refresh());
    return token !== null;
  }

  /**
   * Exchanges the refresh cookie for a new access token. Emits the token, or `null`
   * when the session is gone (the local session is then cleared). Never errors.
   */
  refresh(): Observable<string | null> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = this.http
        .post<ApiResponse<AuthSession>>(
          `${this.api}/auth/refresh`,
          {},
          { withCredentials: true, context: this.quietContext() },
        )
        .pipe(
          map((res) => {
            this.startSession(res.data);
            return res.data.accessToken;
          }),
          catchError(() => {
            this.clearSession();
            return of(null);
          }),
          finalize(() => (this.refreshInFlight = null)),
          shareReplay({ bufferSize: 1, refCount: false }),
        );
    }
    return this.refreshInFlight;
  }

  /** Signs out this session and returns to the login page. */
  logout(options: { redirect?: boolean } = {}): Observable<void> {
    return this.http
      .post<ApiResponse<void>>(`${this.api}/auth/logout`, {}, { withCredentials: true, context: this.quietContext() })
      .pipe(
        map(() => undefined),
        catchError(() => of(undefined)),
        finalize(() => {
          this.clearSession();
          if (options.redirect !== false) void this.router.navigate(['/login']);
        }),
      );
  }

  /** Signs out every session of this user, on every device. */
  logoutEverywhere(): Observable<void> {
    return this.http
      .post<ApiResponse<void>>(`${this.api}/auth/logout-all`, {}, { withCredentials: true })
      .pipe(
        map(() => undefined),
        finalize(() => {
          this.clearSession();
          void this.router.navigate(['/login']);
        }),
      );
  }

  /**
   * Called by the interceptor when a request made with a session can't be authorised
   * (and refreshing didn't help): clears the session and sends the user to sign in.
   */
  handleSessionExpired(returnUrl = this.router.url): void {
    this.clearSession();
    if (!returnUrl.startsWith('/login')) {
      void this.router.navigate(['/login'], { queryParams: { returnUrl, reason: 'expired' } });
    }
  }

  register(request: RegisterRequest): Observable<string> {
    return this.http
      .post<ApiResponse<void>>(`${this.api}/auth/register`, request, { context: this.quietContext() })
      .pipe(map((res) => res.message));
  }

  forgotPassword(email: string): Observable<string> {
    return this.http
      .post<ApiResponse<void>>(`${this.api}/auth/forgot-password`, { email }, { context: this.quietContext() })
      .pipe(map((res) => res.message));
  }

  resetPassword(token: string, newPassword: string): Observable<string> {
    return this.http
      .post<ApiResponse<void>>(
        `${this.api}/auth/reset-password`,
        { token, newPassword },
        { context: this.quietContext() },
      )
      .pipe(map((res) => res.message));
  }

  loadProfile(): Observable<AuthUser> {
    return this.http
      .get<ApiResponse<AuthUser>>(`${this.api}/auth/profile`)
      .pipe(tap((res) => this._user.set(res.data)), map((res) => res.data));
  }

  updateProfile(changes: UpdateProfileRequest): Observable<AuthUser> {
    return this.http
      .put<ApiResponse<AuthUser>>(`${this.api}/auth/profile`, changes, {
        context: new HttpContext().set(SKIP_ERROR_TOAST, true),
      })
      .pipe(tap((res) => this._user.set(res.data)), map((res) => res.data));
  }

  /** Other sessions are signed out by the API; this one receives a fresh token pair. */
  changePassword(currentPassword: string, newPassword: string): Observable<AuthUser> {
    return this.http
      .post<ApiResponse<AuthSession>>(
        `${this.api}/auth/change-password`,
        { currentPassword, newPassword },
        { withCredentials: true, context: new HttpContext().set(SKIP_ERROR_TOAST, true) },
      )
      .pipe(map((res) => this.startSession(res.data)));
  }

  private startSession(session: AuthSession): AuthUser {
    this.accessToken = session.accessToken;
    this._user.set(session.user);
    return session.user;
  }

  private clearSession(): void {
    this.accessToken = null;
    this._user.set(null);
  }

  /** Auth endpoints: no bearer token, no retry loop, caller shows the error. */
  private quietContext(): HttpContext {
    return new HttpContext().set(SKIP_AUTH, true).set(SKIP_ERROR_TOAST, true);
  }
}
