import { randomBytes, randomUUID } from 'node:crypto';
import { argon2id, hash, verify } from 'argon2';
import type { AuthConfig } from '../../config/auth.js';
import { authenticationRequired, HttpError } from '../../errors/http-error.js';
import type { AuthRepository } from './auth.repository.js';
import { createTokens, digestToken } from './auth.tokens.js';

export function createAuthService(config: AuthConfig, repository: AuthRepository) {
  const tokens = createTokens(config);
  let dummyHash: Promise<string> | undefined;

  return {
    async login(email: string, password: string) {
      const account = await repository.findAccount(email);
      const fallback = await (dummyHash ??= hash(randomBytes(32), { type: argon2id }));
      const encoded = account?.passwordHash.startsWith('$argon2id$')
        ? account.passwordHash
        : fallback;
      const valid = await verify(encoded, password);
      if (
        !valid ||
        !account ||
        account.disabledAt ||
        !account.passwordHash.startsWith('$argon2id$')
      ) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      const sessionId = randomUUID();
      const expires = Math.floor(Date.now() / 1000) + config.JWT_REFRESH_TTL_SECONDS;
      const expiresAt = new Date(expires * 1000);
      const issued = tokens.issue(account.id, sessionId, expiresAt);
      await repository.createSession(sessionId, account.id, expiresAt, digestToken(issued.refresh));
      const admin = {
        id: account.id,
        displayName: account.displayName,
        email: account.email,
        role: account.role,
      };
      return { admin, issued };
    },
    async refresh(token: string) {
      const claims = tokens.verify(token, 'refresh');
      if (!claims) throw authenticationRequired();
      const session = await repository.findActiveSession(claims.sid, claims.sub);
      if (!session) throw authenticationRequired();
      const issued = tokens.issue(claims.sub, claims.sid, session.expiresAt);
      const rotated = await repository.rotateSession(
        claims.sid,
        claims.sub,
        digestToken(token),
        digestToken(issued.refresh),
      );
      if (!rotated) throw authenticationRequired();
      return { admin: session.admin, issued };
    },
    async authenticate(token: unknown) {
      const claims = tokens.verify(token, 'access');
      if (!claims) throw authenticationRequired();
      const session = await repository.findActiveSession(claims.sid, claims.sub);
      if (!session) throw authenticationRequired();
      return session.admin;
    },
    async logout(access: unknown, refresh: unknown) {
      const claims = tokens.verify(refresh, 'refresh') ?? tokens.verify(access, 'access');
      if (claims) await repository.revokeSession(claims.sid, claims.sub);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
