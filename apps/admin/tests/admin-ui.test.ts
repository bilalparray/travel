import '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HttpErrorResponse } from '@angular/common/http';
import { BookingStatus, InquiryStatus, PublicationStatus } from '@tuktuk/shared';
import { routes } from '../src/app/app.routes';
import { navigation, visibleNavigation } from '../src/app/core/config/navigation';
import { authGuard, guestGuard, ownerGuard } from '../src/app/core/guards/auth.guards';
import { apiErrorMessage } from '../src/app/shared/ui/admin-feedback';
import { statusPresentation } from '../src/app/shared/ui/status-badge';

test('every navigation target is lazy and lives under the guarded shell', () => {
  const [login, shell] = routes;
  assert.deepEqual(login.canActivate, [guestGuard]);
  assert.deepEqual(shell.canActivate, [authGuard]);
  assert.deepEqual(shell.canActivateChild, [authGuard]);
  const targets = navigation.flatMap((group) => group.links.map((link) => link.path));
  assert.deepEqual(
    shell.children?.slice(1, -1).map((route) => route.path),
    targets,
  );
  assert.ok(shell.children?.slice(1).every((route) => route.loadChildren || route.loadComponent));
  assert.equal(shell.children?.at(-1)?.data?.['missing'], true);
});

test('personal information and settings routes are restricted to owners', () => {
  const restricted = ['inquiries', 'customers', 'settings'];
  assert.deepEqual(visibleNavigation('OWNER'), navigation);
  for (const role of ['MANAGER', 'AGENT'] as const) {
    const paths = visibleNavigation(role).flatMap(group => group.links.map(link => link.path));
    assert.ok(restricted.every(path => !paths.includes(path)));
  }
  const children = routes[1].children ?? [];
  assert.ok(restricted.every(path => children.find(route => route.path === path)?.canActivate?.includes(ownerGuard)));
});

test('every shared publication, booking, and inquiry status has a readable badge', () => {
  const statuses = new Set([
    ...Object.values(PublicationStatus),
    ...Object.values(BookingStatus),
    ...Object.values(InquiryStatus),
  ]);
  assert.equal(Object.keys(statusPresentation).length, statuses.size);
  for (const status of statuses) {
    const [label, tone] = statusPresentation[status];
    assert.equal(label.toUpperCase(), status);
    assert.match(tone, /^(neutral|success|warning|info|danger)$/);
  }
});

test('API feedback uses the error envelope and falls back for server failures', () => {
  const error = { error: { code: 'INVALID_INPUT', message: 'Invalid request body.' } };
  assert.equal(
    apiErrorMessage(new HttpErrorResponse({ status: 400, error }), 'Try again.'),
    error.error.message,
  );
  assert.equal(
    apiErrorMessage(new HttpErrorResponse({ status: 500, error }), 'Try again.'),
    'Try again.',
  );
  assert.equal(apiErrorMessage(new Error('network'), 'Try again.'), 'Try again.');
});
