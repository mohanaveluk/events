import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { authInterceptor } from '../interceptors/auth.interceptor';
import { AuthSession, RoleCode } from './auth.models';
import { AuthService } from './auth.service';

const API = '/api/palmo-events/v1';

export const session = (role = RoleCode.ADMIN, token = 'access-1'): AuthSession => ({
  accessToken: token,
  tokenType: 'Bearer',
  expiresIn: 900,
  user: {
    id: 'u1',
    firstName: 'Lavanya',
    lastName: 'R',
    email: 'admin@palmo.test',
    mobileNumber: null,
    role,
    isActive: true,
    isEmailVerified: true,
    isLocked: false,
    lastLoginAt: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
});

describe('AuthService', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  afterEach(() => http.verify());

  it('starts signed out', () => {
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.getAccessToken()).toBeNull();
  });

  it('login stores the session in memory only and exposes role helpers', async () => {
    const result = firstValueFrom(auth.login('admin@palmo.test', 'pw'));
    const req = http.expectOne(`${API}/auth/login`);
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({ success: true, message: 'Signed in', data: session() });

    await result;
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.isAdmin()).toBe(true);
    expect(auth.displayName()).toBe('Lavanya R');
    expect(auth.initials()).toBe('LR');
    expect(auth.getAccessToken()).toBe('access-1');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('collapses concurrent refreshes into a single request', async () => {
    const a = firstValueFrom(auth.refresh());
    const b = firstValueFrom(auth.refresh());
    const reqs = http.match(`${API}/auth/refresh`);
    expect(reqs.length).toBe(1);
    reqs[0].flush({ success: true, message: 'ok', data: session(RoleCode.USER, 'access-2') });
    expect(await a).toBe('access-2');
    expect(await b).toBe('access-2');
    expect(auth.hasRole(RoleCode.USER)).toBe(true);
  });

  it('ensureSession restores the session from the refresh cookie after a reload', async () => {
    const restored = auth.ensureSession();
    http.expectOne(`${API}/auth/refresh`).flush({ success: true, message: 'ok', data: session() });
    expect(await restored).toBe(true);
    // Already signed in: no further request.
    expect(await auth.ensureSession()).toBe(true);
  });

  it('ensureSession resolves false (never throws) when there is no session', async () => {
    const restored = auth.ensureSession();
    http
      .expectOne(`${API}/auth/refresh`)
      .flush({ success: false, message: 'Not signed in', error: 'INVALID_REFRESH_TOKEN' }, { status: 401, statusText: 'Unauthorized' });
    expect(await restored).toBe(false);
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('logout clears the session even if the API call fails, then goes to /login', async () => {
    const login = firstValueFrom(auth.login('a', 'b'));
    http.expectOne(`${API}/auth/login`).flush({ success: true, message: '', data: session() });
    await login;

    const done = firstValueFrom(auth.logout(), { defaultValue: undefined });
    http.expectOne(`${API}/auth/logout`).flush(null, { status: 500, statusText: 'Server Error' });
    await done;
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.getAccessToken()).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });

  it('handleSessionExpired sends a signed-in user to login with a return URL', async () => {
    const login = firstValueFrom(auth.login('a', 'b'));
    http.expectOne(`${API}/auth/login`).flush({ success: true, message: '', data: session() });
    await login;

    auth.handleSessionExpired('/admin/profile');
    expect(auth.isAuthenticated()).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { returnUrl: '/admin/profile', reason: 'expired' },
    });
  });
});
