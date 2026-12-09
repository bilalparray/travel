import { createHash, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { AuthConfig } from '../../config/auth.js';

const claimsSchema = z.object({
  sub: z.uuid(),
  sid: z.uuid(),
  jti: z.uuid(),
  exp: z.number().int(),
  kind: z.enum(['access', 'refresh']),
});
type TokenKind = 'access' | 'refresh';

export function digestToken(token: string) {
  return createHash('sha256').update(token).digest();
}

export function createTokens(config: AuthConfig) {
  const secret = (kind: TokenKind) =>
    kind === 'access' ? config.JWT_ACCESS_SECRET : config.JWT_REFRESH_SECRET;
  const scope = { issuer: config.JWT_ISSUER, audience: config.JWT_AUDIENCE };

  function sign(kind: TokenKind, adminId: string, sessionId: string, expires: number) {
    return jwt.sign({ sid: sessionId, kind, exp: expires }, secret(kind), {
      ...scope,
      algorithm: 'HS256',
      subject: adminId,
      jwtid: randomUUID(),
    });
  }

  return {
    issue(adminId: string, sessionId: string, expiresAt: Date) {
      const expires = Math.floor(expiresAt.getTime() / 1000);
      const accessExpires = Math.min(
        expires,
        Math.floor(Date.now() / 1000) + config.JWT_ACCESS_TTL_SECONDS,
      );
      return {
        access: sign('access', adminId, sessionId, accessExpires),
        refresh: sign('refresh', adminId, sessionId, expires),
        accessExpiresAt: new Date(accessExpires * 1000),
        sessionExpiresAt: expiresAt,
      };
    },
    verify(token: unknown, kind: TokenKind) {
      if (typeof token !== 'string' || token.length > 2048) return null;
      try {
        const claims = claimsSchema.safeParse(
          jwt.verify(token, secret(kind), {
            ...scope,
            algorithms: ['HS256'],
          }),
        );
        return claims.success && claims.data.kind === kind ? claims.data : null;
      } catch {
        return null;
      }
    },
  };
}
