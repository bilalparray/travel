import 'dotenv/config';
import { z } from 'zod';

const optional = z.preprocess((value) => (value === '' ? undefined : value), z.string().optional());
const origin = z.url({ protocol: /^https?$/ }).transform((value) => new URL(value).origin);
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: optional,
  DIRECT_URL: optional,
  WEBSITE_URL: origin.default('http://localhost:4200'),
  ADMIN_URL: origin.default('http://localhost:4201'),
  IMAGEKIT_PUBLIC_KEY: optional,
  IMAGEKIT_PRIVATE_KEY: optional,
  IMAGEKIT_URL_ENDPOINT: optional,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(
    `Invalid environment configuration: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}`,
  );
}

export const env = parsed.data;
