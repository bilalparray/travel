import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { z } from 'zod';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { secureDatabaseUrl } from '../src/config/env.js';
import { bootstrapAgency } from '../src/database/bootstrap.js';

const bootstrap = z.object({
  NODE_ENV: z.literal('production'),
  DIRECT_URL: z.string().refine(secureDatabaseUrl),
  BOOTSTRAP_AGENCY_NAME: z.string().trim().min(1).max(120),
  BOOTSTRAP_AGENCY_FULL_NAME: z.string().trim().min(1).max(200),
  BOOTSTRAP_OWNER_EMAIL: z.email().max(254).transform(email => email.toLowerCase()),
  BOOTSTRAP_OWNER_NAME: z.string().trim().min(1).max(120),
  BOOTSTRAP_OWNER_PASSWORD: z.string().min(16).max(256),
});
const parsed = bootstrap.safeParse(process.env);
if (!parsed.success) {
  throw new Error('Invalid production bootstrap configuration: ' + parsed.error.issues.map(issue => issue.path.join('.')).join(', '));
}
const values = parsed.data;
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: values.DIRECT_URL }) });
try {
  const created = await bootstrapAgency(db, {
    agencyName: values.BOOTSTRAP_AGENCY_NAME, fullName: values.BOOTSTRAP_AGENCY_FULL_NAME,
    ownerEmail: values.BOOTSTRAP_OWNER_EMAIL, ownerName: values.BOOTSTRAP_OWNER_NAME,
    ownerPassword: values.BOOTSTRAP_OWNER_PASSWORD,
  });
  console.info(created ? 'Agency and first owner initialized.' : 'The configured owner already exists.');
} finally {
  await db.$disconnect();
}
