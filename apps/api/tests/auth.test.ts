import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { argon2id, hash } from 'argon2';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { loadAuthConfig } from '../src/config/auth.js';
import { handleError } from '../src/errors/http-error.js';
import { requireAdmin, requireAdminRole } from '../src/middleware/admin-auth.js';
import { createAuthRepository } from '../src/modules/auth/auth.repository.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { ACCESS_COOKIE, createCookies } from '../src/modules/auth/auth.cookies.js';
import { createAuthService } from '../src/modules/auth/auth.service.js';

const origin = 'http://localhost:4201';
const config = loadAuthConfig({
  JWT_ACCESS_SECRET: 'test-only-access-key-for-authentication',
  JWT_REFRESH_SECRET: 'test-only-refresh-key-for-authentication',
  AUTH_ALLOWED_ORIGINS: origin,
});
const password = 'example test password';
const passwordHash = hash(password, { type: argon2id });
const admin = {
  id: randomUUID(),
  displayName: 'Test Owner',
  email: 'owner@example.test',
  role: 'OWNER' as const,
};
type Session = {
  id: string;
  adminId: string;
  expiresAt: Date;
  refreshTokenHash: Uint8Array;
  revokedAt: Date | null;
};
type SessionWhere = {
  id: string;
  adminId: string;
  revokedAt: null;
  expiresAt?: { gt: Date };
  admin?: { disabledAt: null };
  refreshTokenHash?: Uint8Array | { not: Uint8Array };
};

async function fixture(context: TestContext, disabled = false, settings = config) {
  const account = {
    ...admin,
    disabledAt: disabled ? new Date() : null,
    passwordHash: await passwordHash,
  };
  const sessions = new Map<string, Session>();
  const actions: string[] = [];
  function matches(where: SessionWhere) {
    const session = sessions.get(where.id);
    if (
      !session ||
      session.adminId !== where.adminId ||
      session.revokedAt ||
      (where.expiresAt && session.expiresAt <= where.expiresAt.gt) ||
      (where.admin && account.disabledAt)
    )
      return undefined;
    const digest = where.refreshTokenHash;
    if (digest) {
      const equal = (value: Uint8Array) => Buffer.from(session.refreshTokenHash).equals(value);
      if (digest instanceof Uint8Array ? !equal(digest) : equal(digest.not)) return undefined;
    }
    return session;
  }

  const mockDb = {
    adminAccount: {
      findUnique: async ({ where }: { where: { email: string } }) =>
        where.email === account.email ? account : null,
    },
    adminSession: {
      create: async ({ data }: { data: Omit<Session, 'revokedAt'> }) =>
        sessions.set(data.id, { ...data, revokedAt: null }),
      findFirst: async ({ where }: { where: SessionWhere }) => {
        const session = matches(where);
        return session ? { expiresAt: new Date(session.expiresAt), admin } : null;
      },
      updateMany: async ({ where, data }: { where: SessionWhere; data: Partial<Session> }) => {
        const session = matches(where);
        if (session) Object.assign(session, data);
        return { count: Number(!!session) };
      },
    },
    auditLog: {
      create: async ({ data }: { data: { action: string; entityType: string } }) => {
        assert.equal(data.entityType, 'ADMIN_SESSION');
        assert.ok(['CREATE', 'REVOKE_SESSION'].includes(data.action));
        actions.push(data.action);
      },
    },
    $transaction: async (task: Promise<unknown>[] | ((db: unknown) => unknown)) =>
      Array.isArray(task) ? Promise.all(task) : task(mockDb),
  };

  const repository = createAuthRepository(mockDb as unknown as PrismaClient);
  const app = express();
  app.use(
    '/test',
    cookieParser(),
    requireAdmin(createAuthService(settings, repository), createCookies(settings).names.access),
  );
  app.get('/test/agent-only', requireAdminRole('AGENT'), (_request, response) =>
    response.sendStatus(204),
  );
  app.use(createApp({ config: settings, repository }));
  app.use(handleError);

  const server = app.listen(0, '127.0.0.1');
  context.after(
    () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  );
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  function request(
    path: string,
    options: {
      body?: unknown;
      cookies?: string;
      method?: string;
      headers?: Record<string, string>;
    } = {},
  ) {
    return fetch(base + path, {
      method: options.method ?? 'GET',
      headers: {
        Origin: origin,
        'X-TukTuk-CSRF': '1',
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(options.cookies ? { Cookie: options.cookies } : {}),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  }

  const api = '/api/v1/auth';
  const login = (body: unknown = { email: ' OWNER@example.test ', password }) =>
    request(api + '/login', { method: 'POST', body });
  const me = (cookies?: string) => request(api + '/me', { cookies });
  const refresh = (cookies: string) => request(api + '/refresh', { method: 'POST', cookies });
  const logout = (cookies?: string) => request(api + '/logout', { method: 'POST', cookies });
  return { login, me, refresh, logout, request, sessions, actions, account };
}

const cookieHeader = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');

test('normalizes login, returns safe fields and issues host-only cookies tied to a session digest', async (context) => {
  const fixtureState = await fixture(context);
  const result = await fixtureState.login();
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), admin);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  const cookies = result.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.match(cookies[0]!, /Path=\/api\/v1;/);
  assert.match(cookies[1]!, /Path=\/api\/v1\/auth;/);
  for (const cookie of cookies) {
    assert.match(cookie, /HttpOnly; SameSite=Lax/);
    assert.doesNotMatch(cookie, /Domain=/);
  }
  assert.equal([...fixtureState.sessions.values()][0]!.refreshTokenHash.byteLength, 32);
  assert.deepEqual(fixtureState.actions, ['CREATE']);
  const me = await fixtureState.me(cookieHeader(result));
  assert.equal(me.status, 200);
  assert.deepEqual(await me.json(), admin);
});

test('incorrect, unknown and disabled credentials produce the same 401', async (context) => {
  const { login } = await fixture(context);
  const disabled = await fixture(context, true);
  for (const result of [
    await login({ email: admin.email, password: 'wrong' }),
    await login({ email: 'unknown@example.test', password }),
    await disabled.login(),
  ]) {
    assert.equal(result.status, 401);
    assert.deepEqual(await result.json(), {
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
    });
    assert.equal(result.headers.getSetCookie().length, 0);
  }
});

test('invalid requests return 400 and repeated login attempts return 429', async (context) => {
  const { login } = await fixture(context);
  for (let i = 0; i < 10; i++) assert.equal((await login({ email: 'bad' })).status, 400);
  const limited = await login();
  assert.equal(limited.status, 429);
  assert.ok(limited.headers.get('retry-after'));
});

test('requires valid and unexpired access tokens and sufficient role', async (context) => {
  const { login, me, request, sessions } = await fixture(context);
  assert.equal((await me()).status, 401);
  assert.equal((await me(`${ACCESS_COOKIE}=invalid`)).status, 401);
  const cookies = cookieHeader(await login());
  const expired = jwt.sign(
    { sid: [...sessions.keys()][0], kind: 'access', exp: 1 },
    config.JWT_ACCESS_SECRET,
    {
      subject: admin.id,
      jwtid: randomUUID(),
      issuer: config.JWT_ISSUER,
      audience: config.JWT_AUDIENCE,
    },
  );
  assert.equal((await me(`${ACCESS_COOKIE}=${expired}`)).status, 401);
  for (const overrides of [
    { audience: 'wrong' },
    { issuer: 'wrong' },
    { algorithm: 'HS384' as const },
  ]) {
    const invalid = jwt.sign(
      { sid: [...sessions.keys()][0], kind: 'access' },
      config.JWT_ACCESS_SECRET,
      {
        subject: admin.id,
        jwtid: randomUUID(),
        issuer: config.JWT_ISSUER,
        audience: config.JWT_AUDIENCE,
        expiresIn: 300,
        ...overrides,
      },
    );
    assert.equal((await me(`${ACCESS_COOKIE}=${invalid}`)).status, 401);
  }
  assert.equal((await request('/test/agent-only', { cookies })).status, 403);
  assert.equal((await request('/test/agent-only')).status, 401);
});

test('secure cookie mode uses host prefixes and exact credentialed CORS origins', async (context) => {
  const { login, me, request } = await fixture(context, false, {
    ...config,
    AUTH_COOKIE_SECURE: true,
  });
  const loggedIn = await login();
  assert.equal(loggedIn.status, 200);
  for (const cookie of loggedIn.headers.getSetCookie()) {
    assert.match(cookie, /^__Host-tuktuk_admin_/);
    assert.match(cookie, /Path=\/;/);
    assert.match(cookie, /HttpOnly; Secure; SameSite=Lax/);
    assert.doesNotMatch(cookie, /Domain=/);
  }
  assert.equal((await me(cookieHeader(loggedIn))).status, 200);
  const preflight = {
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'X-TukTuk-CSRF',
  };
  const allowed = await request('/api/v1/auth/logout', { method: 'OPTIONS', headers: preflight });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), origin);
  assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
  const rejected = await request('/api/v1/auth/logout', {
    method: 'OPTIONS',
    headers: { ...preflight, Origin: 'https://foreign.example' },
  });
  assert.equal(rejected.headers.get('access-control-allow-origin'), null);
});

test('refresh rotates the digest without extending the session, and reuse revokes the family', async (context) => {
  const { login, me, refresh, sessions, actions } = await fixture(context);
  const original = cookieHeader(await login());
  const session = [...sessions.values()][0]!;
  const firstDigest = session.refreshTokenHash;
  const initialExpiry = session.expiresAt.getTime();
  const rotated = await refresh(original);
  assert.equal(rotated.status, 200);
  const current = cookieHeader(rotated);
  assert.notEqual(current, original);
  assert.notDeepEqual(session.refreshTokenHash, firstDigest);
  assert.equal(session.expiresAt.getTime(), initialExpiry);
  assert.equal((await me(current)).status, 200);
  assert.equal((await refresh(original)).status, 401);
  assert.equal((await me(current)).status, 401);
  assert.equal((await refresh(current)).status, 401);
  assert.ok(actions.includes('REVOKE_SESSION'));
});

test('expired, revoked and disabled sessions cannot refresh or use an access token', async (context) => {
  const expired = await fixture(context);
  const expiredCookies = cookieHeader(await expired.login());
  [...expired.sessions.values()][0]!.expiresAt = new Date(0);
  assert.equal((await expired.refresh(expiredCookies)).status, 401);
  assert.equal((await expired.me(expiredCookies)).status, 401);
  const revoked = await fixture(context);
  const revokedCookies = cookieHeader(await revoked.login());
  [...revoked.sessions.values()][0]!.revokedAt = new Date();
  assert.equal((await revoked.refresh(revokedCookies)).status, 401);
  const disabled = await fixture(context);
  const disabledCookies = cookieHeader(await disabled.login());
  disabled.account.disabledAt = new Date();
  assert.equal((await disabled.refresh(disabledCookies)).status, 401);
  assert.equal((await disabled.me(disabledCookies)).status, 401);
});

test('a concurrent pair of refreshes has at most one winner and the reused family is revoked', async (context) => {
  const { login, me, refresh, sessions } = await fixture(context);
  const cookies = cookieHeader(await login());
  const results = await Promise.all([refresh(cookies), refresh(cookies)]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 401]);
  assert.equal(sessions.size, 1);
  assert.equal((await me(cookieHeader(results.find((result) => result.ok)!))).status, 401);
});

test('logout is idempotent and keeps other device sessions active', async (context) => {
  const { login, me, logout, actions } = await fixture(context);
  const session = cookieHeader(await login());
  const other = cookieHeader(await login());
  const signedOut = await logout(session);
  assert.equal(signedOut.status, 204);
  assert.equal(signedOut.headers.getSetCookie().length, 2);
  assert.equal((await logout(session)).status, 204);
  assert.equal((await logout()).status, 204);
  assert.equal((await me(session)).status, 401);
  assert.equal((await me(other)).status, 200);
  assert.equal(actions.filter((action) => action === 'REVOKE_SESSION').length, 1);
});

test('rejects unsafe origins and missing CSRF headers before changing session state', async (context) => {
  const { login, request, me } = await fixture(context);
  const cookies = cookieHeader(await login());
  const invalidHeaders: Record<string, string>[] = [
    { Origin: 'https://foreign.example' },
    { Origin: '' },
    { 'X-TukTuk-CSRF': '' },
  ];
  for (const headers of invalidHeaders) {
    const result = await request('/api/v1/auth/logout', { method: 'POST', cookies, headers });
    assert.equal(result.status, 403);
  }
  assert.equal(
    (await request('/api/v1/auth/me', { cookies, headers: { Origin: 'https://foreign.example' } }))
      .status,
    403,
  );
  assert.equal((await me(cookies)).status, 200);
});
