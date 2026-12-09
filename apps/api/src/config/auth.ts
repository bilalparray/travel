import { z } from 'zod';
import { env } from './env.js';

const schema = z
  .object({
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    JWT_ISSUER: z.string().trim().min(1).default('tuktuk-api'),
    JWT_AUDIENCE: z.string().trim().min(1).default('tuktuk-admin'),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(1).max(3600).default(900),
    JWT_REFRESH_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(2)
      .max(90 * 86400)
      .default(604800),
    AUTH_ALLOWED_ORIGINS: z
      .string()
      .default(env.ADMIN_URL)
      .transform((value, ctx) => {
        const origins = value.split(',').map((entry) => entry.trim());
        for (const origin of origins) {
          try {
            const url = new URL(origin);
            if (
              url.origin === origin &&
              ['https:', 'http:'].includes(url.protocol) &&
              (env.NODE_ENV !== 'production' || url.protocol === 'https:')
            )
              continue;
          } catch {
            // Invalid URL.
          }
          ctx.addIssue({ code: 'custom', message: 'Expected an explicit frontend origin' });
          return z.NEVER;
        }
        return [...new Set(origins)];
      }),
    AUTH_COOKIE_SECURE: z
      .enum(['true', 'false'])
      .default(env.NODE_ENV === 'production' ? 'true' : 'false')
      .transform((value) => value === 'true'),
    AUTH_COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  })
  .refine((value) => value.JWT_ACCESS_SECRET !== value.JWT_REFRESH_SECRET, {
    path: ['JWT_REFRESH_SECRET'],
    message: 'Use distinct signing secrets',
  })
  .refine((value) => value.JWT_ACCESS_TTL_SECONDS < value.JWT_REFRESH_TTL_SECONDS, {
    path: ['JWT_REFRESH_TTL_SECONDS'],
    message: 'Session lifetime must exceed access token lifetime',
  })
  .refine(
    (value) =>
      value.AUTH_COOKIE_SECURE ||
      (env.NODE_ENV !== 'production' && value.AUTH_COOKIE_SAME_SITE !== 'none'),
    {
      path: ['AUTH_COOKIE_SECURE'],
      message: 'Secure cookies are required for this configuration',
    },
  );

export type AuthConfig = z.output<typeof schema>;

export function loadAuthConfig(source: NodeJS.ProcessEnv = process.env): AuthConfig {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(
      `Invalid authentication configuration: ${[...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))].join(', ')}`,
    );
  }
  return parsed.data;
}
