import 'dotenv/config';
import { isIP } from 'node:net';
import { z } from 'zod';

const optional = z.preprocess((value) => (value === '' ? undefined : value), z.string().optional());
const origin = z.url({ protocol: /^https?$/ }).transform((value) => new URL(value).origin);
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: optional,
  TRUSTED_PROXIES: z.string().default('').transform((value, context) => {
    const proxies = value.split(',').map(entry => entry.trim()).filter(Boolean);
    for (const proxy of proxies) {
      if (proxy === 'loopback') continue;
      const [address, prefix, extra] = proxy.split('/');
      const ip = isIP(address ?? '');
      if (ip && extra === undefined && (prefix === undefined ||
          (/^[1-9]\d*$/.test(prefix) && Number(prefix) <= (ip === 4 ? 32 : 128)))) continue;
      context.addIssue({ code: 'custom', message: 'Use explicit trusted proxy addresses or subnets.' });
      return z.NEVER;
    }
    return proxies;
  }),
  DATABASE_URL: optional,
  DIRECT_URL: optional,
  WEBSITE_URL: origin.default('http://localhost:4200'),
  ADMIN_URL: origin.default('http://localhost:4201'),
  IMAGEKIT_PUBLIC_KEY: optional,
  IMAGEKIT_PRIVATE_KEY: optional,
  IMAGEKIT_URL_ENDPOINT: optional,
}).superRefine((value, context) => {
  if (value.NODE_ENV !== 'production') return;
  for (const key of ['WEBSITE_URL', 'ADMIN_URL'] as const) {
    if (!value[key].startsWith('https://')) {
      context.addIssue({ code: 'custom', path: [key], message: 'Production origins must use HTTPS.' });
    }
  }
  if (!value.DATABASE_URL || !secureDatabaseUrl(value.DATABASE_URL)) {
    context.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'Production requires a TLS PostgreSQL connection.' });
  }
});

export function secureDatabaseUrl(value: string) {
  try {
    const url = new URL(value);
    return ['postgres:', 'postgresql:'].includes(url.protocol) && !!url.hostname && !!url.pathname.slice(1)
      && ['require', 'verify-ca', 'verify-full'].includes(url.searchParams.get('sslmode') ?? '');
  } catch {
    return false;
  }
}

export function loadEnvironment(source: NodeJS.ProcessEnv = process.env) {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(
      `Invalid environment configuration: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}`,
    );
  }
  return { ...parsed.data, HOST: parsed.data.HOST ?? (parsed.data.NODE_ENV === 'production' ? '127.0.0.1' : '0.0.0.0') };
}

export const env = loadEnvironment();
