import { Router, type RequestHandler } from 'express';
import type { AuthConfig } from '../../config/auth.js';
import { HttpError } from '../../errors/http-error.js';
import { adminRequestProtection, requireAdmin } from '../../middleware/admin-auth.js';
import { createAuthController } from './auth.controller.js';
import { createCookies } from './auth.cookies.js';
import type { AuthRepository } from './auth.repository.js';
import { createAuthService } from './auth.service.js';

function loginRateLimit(): RequestHandler {
  const windowMs = 15 * 60 * 1000;
  const attempts = new Map<string, number>();
  let resetAt = Date.now() + windowMs;

  return (request, response, next) => {
    const now = Date.now();
    if (now >= resetAt) {
      attempts.clear();
      resetAt = now + windowMs;
    }
    const key = request.ip ?? 'unknown';
    const count = attempts.get(key) ?? 0;
    if (count >= 10 || (count === 0 && attempts.size >= 10_000)) {
      response.set('Retry-After', String(Math.ceil((resetAt - now) / 1000)));
      throw new HttpError(429, 'RATE_LIMITED', 'Too many sign-in attempts. Try again later.');
    }
    attempts.set(key, count + 1);
    next();
  };
}

export function createAuthRouter(config: AuthConfig, repository: AuthRepository) {
  const router = Router();
  const service = createAuthService(config, repository);
  const cookies = createCookies(config);
  const controller = createAuthController(service, cookies);
  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  router.use(adminRequestProtection(config));
  router.post('/login', loginRateLimit(), controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', requireAdmin(service, cookies.names.access), controller.me);
  return router;
}
