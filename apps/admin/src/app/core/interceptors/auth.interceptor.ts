import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService, SKIP_AUTH_REFRESH } from '../../features/auth/services/auth.service';
import { ADMIN_API } from '../config/api';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const api = new URL(inject(ADMIN_API));
  const url = new URL(request.url, inject(DOCUMENT).baseURI);
  if (url.origin !== api.origin || !url.pathname.startsWith(`${api.pathname}/`))
    return next(request);

  const replayable = ['GET', 'HEAD'].includes(request.method);
  const safe = replayable || request.method === 'OPTIONS';
  const authorized = request.clone({
    withCredentials: true,
    ...(safe ? {} : { setHeaders: { 'X-TukTuk-CSRF': '1' } }),
  });
  if (!replayable || request.context.get(SKIP_AUTH_REFRESH)) return next(authorized);

  const auth = inject(AuthService);
  const router = inject(Router);
  return next(authorized).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401) {
        return throwError(() => error);
      }
      return auth.refresh().pipe(
        catchError((refreshError: unknown) => {
          if (auth.admin() === null) void router.navigateByUrl('/login');
          return throwError(() => refreshError);
        }),
        switchMap(() => next(authorized)),
      );
    }),
  );
};
