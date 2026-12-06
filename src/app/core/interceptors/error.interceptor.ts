import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { ToastrService } from 'ngx-toastr';
import { catchError, throwError } from 'rxjs';

import { describeHttpError, SKIP_ERROR_TOAST } from '../api/api.models';

/**
 * Surfaces HTTP failures as toasts using the API's error envelope message.
 * Skipped for requests marked SKIP_ERROR_TOAST (the screen shows the error inline)
 * and for 401s, which the auth interceptor turns into a redirect to login.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const toastr = inject(ToastrService);

  return next(req).pipe(
    catchError((error: unknown) => {
      const silent =
        req.context.get(SKIP_ERROR_TOAST) || (error instanceof HttpErrorResponse && error.status === 401);
      if (!silent) {
        const { message } = describeHttpError(error);
        const title =
          error instanceof HttpErrorResponse && error.status === 403 ? 'Not allowed' : 'Request failed';
        toastr.error(message, title);
      }
      return throwError(() => error);
    }),
  );
};
