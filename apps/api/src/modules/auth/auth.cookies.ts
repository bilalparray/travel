import type { CookieOptions, Response } from 'express';
import type { AuthConfig } from '../../config/auth.js';
import { API_PREFIX } from '../../constants/api.js';
import type { createTokens } from './auth.tokens.js';

export const ACCESS_COOKIE = 'tuktuk_admin_access';
export const REFRESH_COOKIE = 'tuktuk_admin_refresh';

export function createCookies(config: AuthConfig) {
  // The host prefix prevents HTTPS sibling subdomains from injecting domain cookies.
  const prefix = config.AUTH_COOKIE_SECURE ? '__Host-' : '';
  const names = { access: prefix + ACCESS_COOKIE, refresh: prefix + REFRESH_COOKIE };
  const options: CookieOptions = {
    httpOnly: true,
    secure: config.AUTH_COOKIE_SECURE,
    sameSite: config.AUTH_COOKIE_SAME_SITE,
  };
  const access = { ...options, path: config.AUTH_COOKIE_SECURE ? '/' : API_PREFIX };
  const refresh = { ...options, path: config.AUTH_COOKIE_SECURE ? '/' : `${API_PREFIX}/auth` };
  return {
    names,
    set(response: Response, tokens: ReturnType<ReturnType<typeof createTokens>['issue']>) {
      response.cookie(names.access, tokens.access, { ...access, expires: tokens.accessExpiresAt });
      response.cookie(names.refresh, tokens.refresh, {
        ...refresh,
        expires: tokens.sessionExpiresAt,
      });
    },
    clear(response: Response) {
      response.clearCookie(names.access, access);
      response.clearCookie(names.refresh, refresh);
    },
  };
}
