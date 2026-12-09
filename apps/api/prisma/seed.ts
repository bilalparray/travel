import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { VehicleCategory } from '@tuktuk/shared';
import { argon2id, hash } from 'argon2';
import { z } from 'zod';
import { PrismaClient } from '../src/generated/prisma/client.js';

const adminSchema = z.object({
  email: z.email().max(254),
  name: z.string().min(1).max(120),
  password: z.string().min(12).max(256),
});

const amenities = [
  { code: 'wifi', name: 'Wi-Fi' },
  { code: 'parking', name: 'Parking' },
  { code: 'air-conditioning', name: 'Air conditioning' },
  { code: 'restaurant', name: 'Restaurant' },
];

const vehicleCategories = {
  HATCHBACK: 'Hatchback',
  SEDAN: 'Sedan',
  SUV: 'SUV',
  VAN: 'Van',
  MINIBUS: 'Minibus',
  BUS: 'Bus',
  OTHER: 'Other',
} satisfies Record<VehicleCategory, string>;

async function seed() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The development seed is disabled in production.');
  }
  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('Configure DIRECT_URL or DATABASE_URL for the development seed.');
  }

  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.SEED_ADMIN_NAME?.trim();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const credentials =
    email || name || password ? adminSchema.safeParse({ email, name, password }) : undefined;
  if (credentials && !credentials.success) {
    throw new Error(
      'Provide a valid seed administrator email and name and a password of 12–256 characters.',
    );
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const admin = credentials?.data;
    const existing =
      admin &&
      (await prisma.adminAccount.findUnique({
        where: { email: admin.email },
        select: { id: true },
      }));
    const passwordHash = admin && !existing ? await hash(admin.password, { type: argon2id }) : null;

    await prisma.$transaction(async (tx) => {
      await tx.agencySettings.upsert({
        where: { singleton: true },
        create: { singleton: true },
        update: {},
      });
      for (const amenity of amenities) {
        await tx.amenity.upsert({ where: { code: amenity.code }, create: amenity, update: {} });
      }
      for (const code of Object.values(VehicleCategory)) {
        await tx.vehicleCategoryRecord.upsert({
          where: { code },
          create: { code, slug: code.toLowerCase(), name: vehicleCategories[code] },
          update: {},
        });
      }
      if (admin && passwordHash) {
        await tx.adminAccount.upsert({
          where: { email: admin.email },
          create: { email: admin.email, displayName: admin.name, passwordHash, role: 'OWNER' },
          update: {},
        });
      }
    }, { timeout: 60_000, maxWait: 10_000 });
  } finally {
    await prisma.$disconnect();
  }
}

await seed();
