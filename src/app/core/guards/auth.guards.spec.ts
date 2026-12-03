import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { ToastrService } from 'ngx-toastr';

import { RoleCode } from '../auth/auth.models';
import { AuthService } from '../auth/auth.service';
import { adminHomeGuard, authGuard, guestGuard, roleGuard } from './auth.guards';

describe('auth guards', () => {
  let auth: {
    ensureSession: ReturnType<typeof vi.fn>;
    hasRole: ReturnType<typeof vi.fn>;
    isAdmin: ReturnType<typeof vi.fn>;
    isAuthenticated: ReturnType<typeof vi.fn>;
  };
  let toastr: { warning: ReturnType<typeof vi.fn> };
  const state = { url: '/admin/users?page=2' } as RouterStateSnapshot;
  const route = {} as ActivatedRouteSnapshot;

  const run = <T>(guard: (r: ActivatedRouteSnapshot, s: RouterStateSnapshot) => T) =>
    TestBed.runInInjectionContext(() => guard(route, state));

  const serialize = (result: unknown) => TestBed.inject(Router).serializeUrl(result as UrlTree);

  beforeEach(() => {
    auth = {
      ensureSession: vi.fn(async () => true),
      hasRole: vi.fn(() => true),
      isAdmin: vi.fn(() => true),
      isAuthenticated: vi.fn(() => false),
    };
    toastr = { warning: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: ToastrService, useValue: toastr },
      ],
    });
  });

  it('authGuard allows a signed-in (or restorable) session', async () => {
    expect(await run(authGuard)).toBe(true);
  });

  it('authGuard redirects to login and remembers where the user was going', async () => {
    auth.ensureSession.mockResolvedValue(false);
    expect(serialize(await run(authGuard))).toBe('/login?returnUrl=%2Fadmin%2Fusers%3Fpage%3D2');
  });

  it('roleGuard blocks a USER from admin pages and explains why', async () => {
    auth.hasRole.mockReturnValue(false);
    expect(serialize(await run(roleGuard(RoleCode.ADMIN)))).toBe('/admin');
    expect(toastr.warning).toHaveBeenCalled();
  });

  it('roleGuard allows the right role', async () => {
    expect(await run(roleGuard(RoleCode.ADMIN))).toBe(true);
    expect(auth.hasRole).toHaveBeenCalledWith(RoleCode.ADMIN);
  });

  it('adminHomeGuard sends non-admins to their profile', () => {
    expect(run(adminHomeGuard)).toBe(true);
    auth.isAdmin.mockReturnValue(false);
    expect(serialize(run(adminHomeGuard))).toBe('/admin/profile');
  });

  it('guestGuard keeps signed-in users off the login page', () => {
    expect(run(guestGuard)).toBe(true);
    auth.isAuthenticated.mockReturnValue(true);
    expect(serialize(run(guestGuard))).toBe('/admin');
  });
});
