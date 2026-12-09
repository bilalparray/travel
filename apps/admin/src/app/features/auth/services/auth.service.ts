import { HttpClient, HttpContext, HttpContextToken, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import type { CurrentAdmin } from '@tuktuk/shared';
import {
  catchError,
  defer,
  finalize,
  firstValueFrom,
  from,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
  tap,
  throwError,
  timeout,
} from 'rxjs';
import { ADMIN_API } from '../../../core/config/api';

export const SKIP_AUTH_REFRESH = new HttpContextToken(() => false);

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ADMIN_API);
  private readonly state = signal<CurrentAdmin | null | undefined>(undefined);
  private restoration?: Observable<CurrentAdmin | null>;
  private refreshing?: Observable<CurrentAdmin>;
  private signingOut = false;
  readonly admin = this.state.asReadonly();

  private options() {
    return { context: new HttpContext().set(SKIP_AUTH_REFRESH, true), withCredentials: true };
  }

  private me() {
    return this.http.get<CurrentAdmin>(`${this.api}/auth/me`, this.options()).pipe(timeout(15_000));
  }

  private withSessionLock<T>(operation: () => Observable<T>): Observable<T> {
    // The cookies are shared by tabs on this admin origin.
    return defer(() => {
      const locks = globalThis.navigator?.locks;
      return locks
        ? from(
            locks
              .request('tuktuk-admin-session', () => firstValueFrom(operation()))
              .then<T>((result) => result),
          )
        : operation();
    });
  }

  restore(): Observable<CurrentAdmin | null> {
    const current = this.state();
    if (current !== undefined) return of(current);
    return (this.restoration ??= this.me().pipe(
      catchError((error: unknown) =>
        error instanceof HttpErrorResponse && error.status === 401
          ? this.refresh()
          : throwError(() => error),
      ),
      catchError(() => of(null)),
      tap((admin) => this.state.set(admin)),
      finalize(() => {
        this.restoration = undefined;
      }),
      shareReplay(1),
    ));
  }

  login(email: string, password: string) {
    return this.withSessionLock(() =>
      this.http
        .post<CurrentAdmin>(`${this.api}/auth/login`, { email, password }, this.options())
        .pipe(
          timeout(15_000),
          tap((admin) => this.state.set(admin)),
        ),
    );
  }

  refresh(): Observable<CurrentAdmin> {
    if (this.signingOut) return throwError(() => new Error('Sign-out in progress'));
    return (this.refreshing ??= this.withSessionLock(() =>
      this.me().pipe(
        catchError((error: unknown) => {
          if (!(error instanceof HttpErrorResponse) || error.status !== 401) {
            return throwError(() => error);
          }
          return this.http
            .post<CurrentAdmin>(`${this.api}/auth/refresh`, {}, this.options())
            .pipe(timeout(15_000));
        }),
      ),
    ).pipe(
      tap((admin) => this.state.set(admin)),
      catchError((error: unknown) => {
        this.state.set(null);
        return throwError(() => error);
      }),
      finalize(() => {
        this.refreshing = undefined;
      }),
      shareReplay(1),
    ));
  }

  logout() {
    return defer(() => {
      this.signingOut = true;
      const pending = this.refreshing?.pipe(
        map(() => undefined),
        catchError(() => of(undefined)),
      );
      return (pending ?? of(undefined)).pipe(
        switchMap(() =>
          this.withSessionLock(() =>
            this.http
              .post<void>(`${this.api}/auth/logout`, {}, this.options())
              .pipe(timeout(15_000)),
          ),
        ),
        tap(() => this.state.set(null)),
        finalize(() => {
          this.signingOut = false;
        }),
      );
    });
  }
}
