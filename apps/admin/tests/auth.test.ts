import '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOCUMENT } from '@angular/common';
import {
  HttpClient,
  HttpErrorResponse,
  HttpRequest,
  HttpResponse,
  type HttpEvent,
} from '@angular/common/http';
import { Injector, runInInjectionContext } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { Router } from '@angular/router';
import { BRAND_CONFIG, type CurrentAdmin } from '@tuktuk/shared';
import { firstValueFrom, of, Subject, throwError, type Observable } from 'rxjs';
import { ADMIN_API } from '../src/app/core/config/api';
import { BRAND } from '../src/app/core/config/brand';
import { authGuard, guestGuard } from '../src/app/core/guards/auth.guards';
import { authInterceptor } from '../src/app/core/interceptors/auth.interceptor';
import { Login } from '../src/app/features/auth/pages/login';
import { AuthService } from '../src/app/features/auth/services/auth.service';

const base = 'http://localhost:4201';
const api = base + '/api/v1';
const admin: CurrentAdmin = {
  id: 'admin-id',
  displayName: 'Owner',
  email: 'owner@example.test',
  role: 'OWNER',
};
const unauthorized = () => throwError(() => new HttpErrorResponse({ status: 401 }));

function setup() {
  const visits: string[] = [];
  const calls: string[] = [];
  const handlers: {
    me: () => Observable<CurrentAdmin>;
    refresh: () => Observable<CurrentAdmin>;
    login: () => Observable<CurrentAdmin>;
    logout: () => Observable<void>;
  } = {
    me: () => of(admin),
    refresh: () => of(admin),
    login: () => of(admin),
    logout: () => of(undefined),
  };
  const http = {
    get(url: string) {
      assert.equal(url, api + '/auth/me');
      calls.push('me');
      return handlers.me();
    },
    post(url: string) {
      const operation = url.split('/').at(-1);
      if (operation !== 'refresh' && operation !== 'login' && operation !== 'logout') {
        throw new Error('Unexpected HTTP request');
      }
      calls.push(operation);
      return handlers[operation]();
    },
  };
  const injector = Injector.create({
    providers: [
      AuthService,
      FormBuilder,
      { provide: ADMIN_API, useValue: api },
      { provide: BRAND, useValue: BRAND_CONFIG },
      { provide: DOCUMENT, useValue: { baseURI: base } },
      { provide: HttpClient, useValue: http },
      {
        provide: Router,
        useValue: {
          createUrlTree: (segments: string[]) => segments.join('/'),
          navigateByUrl: async (url: string) => {
            visits.push(url);
            return true;
          },
        },
      },
    ],
  });
  const run = <T>(fn: () => T) => runInInjectionContext(injector, fn);
  return { visits, calls, handlers, run, auth: injector.get(AuthService) };
}

test('login form validates input and prevents duplicate valid submissions', async () => {
  const { run, calls, handlers, visits } = setup();
  const login = run(() => new Login());
  login.form.setValue({ email: 'invalid', password: '' });
  assert.equal(login.form.valid, false);
  await login.submit();
  assert.equal(login.form.controls.email.touched, true);
  assert.deepEqual(calls, []);
  login.form.setValue({ email: admin.email, password: 'test password' });
  const response = new Subject<CurrentAdmin>();
  handlers.login = () => response;
  const pending = login.submit();
  await login.submit();
  assert.equal(login.loading(), true);
  response.next(admin);
  await pending;
  assert.deepEqual(calls, ['login']);
  assert.deepEqual(visits, ['/dashboard']);
  assert.equal(login.loading(), false);
});

test('invalid credentials surface the generic login error', async () => {
  const { run, handlers, visits } = setup();
  handlers.login = unauthorized;
  const login = run(() => new Login());
  login.form.setValue({ email: admin.email, password: 'test password' });
  await login.submit();
  assert.equal(login.error(), 'Invalid email or password.');
  assert.deepEqual(visits, []);
});

test('guards block anonymous access and restore valid sessions before navigation', async () => {
  const signedOut = setup();
  signedOut.handlers.me = unauthorized;
  signedOut.handlers.refresh = unauthorized;
  assert.equal(
    await firstValueFrom(signedOut.run(() => authGuard(null!, null!)) as Observable<unknown>),
    '/login',
  );
  const signedIn = setup();
  assert.equal(
    await firstValueFrom(signedIn.run(() => authGuard(null!, null!)) as Observable<unknown>),
    true,
  );
  assert.equal(
    await firstValueFrom(signedIn.run(() => guestGuard(null!, null!)) as Observable<unknown>),
    '/dashboard',
  );
  assert.deepEqual(signedIn.auth.admin(), admin);
  assert.deepEqual(signedIn.calls, ['me']);
});

test('restoration refreshes an expired access cookie', async () => {
  const { auth, calls, handlers } = setup();
  handlers.me = unauthorized;
  assert.deepEqual(await firstValueFrom(auth.restore()), admin);
  assert.deepEqual(calls, ['me', 'me', 'refresh']);
});

test('eligible failures share one refresh and replay each request once', async () => {
  const { run, handlers, calls } = setup();
  handlers.me = unauthorized;
  const refresh = new Subject<CurrentAdmin>();
  handlers.refresh = () => refresh;
  const requests = new Map<string, number>();
  const next = (request: HttpRequest<unknown>) => {
    assert.equal(request.withCredentials, true);
    const count = (requests.get(request.url) ?? 0) + 1;
    requests.set(request.url, count);
    return count === 1 ? unauthorized() : of<HttpEvent<unknown>>(new HttpResponse({ status: 200 }));
  };
  const a = firstValueFrom(run(() => authInterceptor(new HttpRequest('GET', api + '/a'), next)));
  const b = firstValueFrom(run(() => authInterceptor(new HttpRequest('GET', api + '/b'), next)));
  assert.deepEqual(calls, ['me', 'refresh']);
  refresh.next(admin);
  await Promise.all([a, b]);
  assert.deepEqual([...requests.values()], [2, 2]);
});

test('mutations carry the CSRF header and are never replayed', async () => {
  const { run, calls } = setup();
  let attempts = 0;
  const result = run(() =>
    authInterceptor(new HttpRequest('POST', api + '/record', {}), (request) => {
      attempts++;
      assert.equal(request.headers.get('X-TukTuk-CSRF'), '1');
      return unauthorized();
    }),
  );
  await assert.rejects(firstValueFrom(result));
  assert.equal(attempts, 1);
  assert.deepEqual(calls, []);
});

test('refresh failure clears the current administrator and navigates to login', async () => {
  const { auth, run, handlers, visits } = setup();
  await firstValueFrom(auth.restore());
  handlers.me = unauthorized;
  handlers.refresh = unauthorized;
  const result = run(() =>
    authInterceptor(new HttpRequest('GET', api + '/resource'), unauthorized),
  );
  await assert.rejects(firstValueFrom(result));
  assert.equal(auth.admin(), null);
  assert.deepEqual(visits, ['/login']);
});

test('logout requests session revocation and clears the administrator', async () => {
  const { auth, calls } = setup();
  await firstValueFrom(auth.restore());
  await firstValueFrom(auth.logout());
  assert.equal(auth.admin(), null);
  assert.deepEqual(calls, ['me', 'logout']);
});
