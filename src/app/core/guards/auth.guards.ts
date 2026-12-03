import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';

import { RoleCode } from '../auth/auth.models';
import { AuthService } from '../auth/auth.service';

/**
 * Requires a signed-in user. After a page reload the session is restored from the
 * refresh cookie; otherwise the user is sent to /login and brought back afterwards.
 *
 * UI guards are a convenience only: the API enforces every permission itself.
 */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (await auth.ensureSession()) return true;
  return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/** Requires one of the given roles (use after authGuard on a parent route). */
export const roleGuard =
  (...roles: RoleCode[]): CanActivateFn =>
  async (_route, state) => {
    // Inject everything before the first await: the injection context ends there.
    const auth = inject(AuthService);
    const router = inject(Router);
    const toastr = inject(ToastrService);
    if (!(await auth.ensureSession())) {
      return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
    }
    if (auth.hasRole(...roles)) return true;
    toastr.warning('You don’t have access to that page.', 'Not allowed');
    return router.createUrlTree(['/admin']);
  };

/** Website content management is ADMIN-only. */
export const adminGuard: CanActivateFn = roleGuard(RoleCode.ADMIN);

/**
 * /admin landing: admins see the dashboard; other users go to their profile
 * (the invoicing screens become the USER home in a later step).
 */
export const adminHomeGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isAdmin() ? true : inject(Router).createUrlTree(['/admin/profile']);
};

/** Keeps signed-in users away from the login/register pages. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isAuthenticated() ? inject(Router).createUrlTree(['/admin']) : true;
};
