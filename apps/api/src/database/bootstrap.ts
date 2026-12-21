import { argon2id, hash } from 'argon2';
import type { PrismaClient } from '../generated/prisma/client.js';
import { seedReferenceData } from './reference-data.js';

export interface BootstrapAgency {
  agencyName: string;
  fullName: string;
  ownerEmail: string;
  ownerName: string;
  ownerPassword: string;
}

export async function bootstrapAgency(db: PrismaClient, values: BootstrapAgency) {
  const passwordHash = await hash(values.ownerPassword, { type: argon2id });
  return db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(413864102)`;
    const agency = await tx.agencySettings.findUnique({ where: { singleton: true } });
    const existingOwner = await tx.adminAccount.findUnique({ where: { email: values.ownerEmail },
      select: { role: true, disabledAt: true } });
    if (agency?.name && agency.name !== values.agencyName) {
      throw new Error('The target database already belongs to an agency with a different name.');
    }
    if (await tx.adminAccount.count()) {
      if (!existingOwner || existingOwner.role !== 'OWNER' || existingOwner.disabledAt !== null) {
        throw new Error('An administrator already exists. Bootstrap cannot add or replace an owner.');
      }
      return false;
    }
    if (!agency) {
      const created = await tx.agencySettings.create({ data: { name: values.agencyName, fullName: values.fullName } });
      await tx.auditLog.create({ data: { entityType: 'AGENCY_SETTINGS', entityId: created.id, action: 'CREATE' } });
    } else if (!agency.name) {
      await tx.agencySettings.update({ where: { id: agency.id }, data: { name: values.agencyName, fullName: values.fullName } });
      await tx.auditLog.create({ data: { entityType: 'AGENCY_SETTINGS', entityId: agency.id, action: 'UPDATE' } });
    }
    await seedReferenceData(tx);
    const owner = await tx.adminAccount.create({ data: {
      email: values.ownerEmail, displayName: values.ownerName, passwordHash, role: 'OWNER',
    } });
    await tx.auditLog.create({ data: { entityType: 'ADMIN_ACCOUNT', entityId: owner.id, action: 'CREATE' } });
    return true;
  }, { timeout: 60_000, maxWait: 10_000 });
}
