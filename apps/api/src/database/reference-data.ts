import { VehicleCategory } from '@tuktuk/shared';
import type { Prisma } from '../generated/prisma/client.js';

const amenities = [
  { code: 'wifi', name: 'Wi-Fi' },
  { code: 'parking', name: 'Parking' },
  { code: 'air-conditioning', name: 'Air conditioning' },
  { code: 'restaurant', name: 'Restaurant' },
];

const vehicleCategories = {
  HATCHBACK: 'Hatchback', SEDAN: 'Sedan', SUV: 'SUV', VAN: 'Van',
  MINIBUS: 'Minibus', BUS: 'Bus', OTHER: 'Other',
} satisfies Record<VehicleCategory, string>;

export async function seedReferenceData(tx: Prisma.TransactionClient) {
  for (const amenity of amenities) {
    await tx.amenity.upsert({ where: { code: amenity.code }, create: amenity, update: {} });
  }
  for (const code of Object.values(VehicleCategory)) {
    await tx.vehicleCategoryRecord.upsert({
      where: { code }, create: { code, slug: code.toLowerCase(), name: vehicleCategories[code] }, update: {},
    });
  }
}
