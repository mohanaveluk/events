import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { session } from '../auth/auth.service.spec';
import { AuthService } from '../auth/auth.service';
import { authInterceptor } from './auth.interceptor';

const API = '/api/palmo-events/v1';
const unauthorized = (error: string) => ({
  body: { success: false, message: 'nope', error },
  opts: { status: 401, statusText: 'Unauthorized' },
});

describe('authInterceptor', () => {
  let http: HttpClient;
  let ctrl: HttpTestingController;
  let auth: AuthService;
  let router: Router;

  const signIn = async (token = 'access-1') => {
    const p = firstValueFrom(auth.login('a@b.test', 'pw'));
    ctrl.expectOne(`${API}/auth/login`).flush({ success: true, message: '', data: session(undefined, token) });
    await p;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  afterEach(() => ctrl.verify());

  it('adds the bearer token to API calls only', async () => {
    await signIn();
    http.get(`${API}/users`).subscribe();
    http.get('https://fonts.googleapis.com/css').subscribe();

    const api = ctrl.expectOne(`${API}/users`);
    expect(api.request.headers.get('Authorization')).toBe('Bearer access-1');
    expect(api.request.withCredentials).toBe(true);
    const external = ctrl.expectOne('https://fonts.googleapis.com/css');
    expect(external.request.headers.has('Authorization')).toBe(false);
    api.flush({});
    external.flush({});
  });

  it('refreshes an expired token once and retries the original request', async () => {
    await signIn('old');
    const result = firstValueFrom(http.get<{ ok: boolean }>(`${API}/users`));

    const first = ctrl.expectOne(`${API}/users`);
    const e = unauthorized('TOKEN_EXPIRED');
    first.flush(e.body, e.opts);

    ctrl.expectOne(`${API}/auth/refresh`).flush({ success: true, message: '', data: session(undefined, 'new') });

    const retry = ctrl.expectOne(`${API}/users`);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer new');
    retry.flush({ ok: true });
    expect(await result).toEqual({ ok: true });
  });

  it('shares one refresh between parallel requests that expire together', async () => {
    await signIn('old');
    const a = firstValueFrom(http.get(`${API}/a`));
    const b = firstValueFrom(http.get(`${API}/b`));
    const e = unauthorized('TOKEN_EXPIRED');
    ctrl.expectOne(`${API}/a`).flush(e.body, e.opts);
    ctrl.expectOne(`${API}/b`).flush(e.body, e.opts);

    const refreshes = ctrl.match(`${API}/auth/refresh`);
    expect(refreshes.length).toBe(1);
    refreshes[0].flush({ success: true, message: '', data: session(undefined, 'new') });

    ctrl.expectOne(`${API}/a`).flush('A');
    ctrl.expectOne(`${API}/b`).flush('B');
    expect([await a, await b]).toEqual(['A', 'B']);
  });

  it('sends the user to login when the refresh fails', async () => {
    await signIn('old');
    const result = firstValueFrom(http.get(`${API}/users`)).catch((err) => err);
    const e = unauthorized('TOKEN_EXPIRED');
    ctrl.expectOne(`${API}/users`).flush(e.body, e.opts);
    const r = unauthorized('REFRESH_TOKEN_REUSED');
    ctrl.expectOne(`${API}/auth/refresh`).flush(r.body, r.opts);

    expect((await result).status).toBe(401);
    expect(auth.isAuthenticated()).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(['/login'], expect.anything());
  });

  it('does not try to refresh a revoked session (e.g. account deactivated)', async () => {
    await signIn();
    const result = firstValueFrom(http.get(`${API}/users`)).catch((err) => err);
    const e = unauthorized('SESSION_REVOKED');
    ctrl.expectOne(`${API}/users`).flush(e.body, e.opts);
    ctrl.expectNone(`${API}/auth/refresh`);
    expect((await result).status).toBe(401);
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('passes 403 straight through without refreshing', async () => {
    await signIn();
    const result = firstValueFrom(http.get(`${API}/users`)).catch((err) => err);
    ctrl.expectOne(`${API}/users`).flush({ error: 'FORBIDDEN' }, { status: 403, statusText: 'Forbidden' });
    ctrl.expectNone(`${API}/auth/refresh`);
    expect((await result).status).toBe(403);
    expect(auth.isAuthenticated()).toBe(true);
  });
});
