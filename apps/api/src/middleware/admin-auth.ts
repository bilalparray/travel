import type { RequestHandler } from 'express';
import type { AuthConfig } from '../config/auth.js';
import { authenticationRequired, HttpError } from '../errors/http-error.js';
import type { AuthService } from '../modules/auth/auth.service.js';
import type { AdminRole } from '../generated/prisma/enums.js';

declare module 'express-serve-static-core' {
  interface Request {
    admin?: Awaited<ReturnType<AuthService['authenticate']>>;
  }
}

export function requireAdmin(service: AuthService, accessCookie: string): RequestHandler {
  return async (request, _response, next) => {
    request.admin = await service.authenticate(request.cookies[accessCookie]);
    next();
  };
}

export function requireAdminRole(...roles: AdminRole[]): RequestHandler {
  return (request, _response, next) => {
    if (!request.admin) throw authenticationRequired();
    if (!roles.includes(request.admin.role)) {
      throw new HttpError(403, 'FORBIDDEN', 'You do not have permission for this action.');
    }
    next();
  };
}

export function adminRequestProtection(config: AuthConfig): RequestHandler {
  return (request, _response, next) => {
    const origin = request.get('Origin');
    const safe = ['GET', 'HEAD', 'OPTIONS'].includes(request.method);
    if (
      (origin && !config.AUTH_ALLOWED_ORIGINS.includes(origin)) ||
      (!safe && (!origin || request.get('X-TukTuk-CSRF') !== '1'))
    ) {
      throw new HttpError(403, 'CSRF_REJECTED', 'Request origin or CSRF header is invalid.');
    }
    next();
  };
}
