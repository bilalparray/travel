import type { z } from 'zod';
import { HttpError } from '../../errors/http-error.js';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import type { assistedInquiry, inquiryInput, inquiryFilters, inquiryUpdate, customerFilters,
  customerUpdate, historyFilters, settingsUpdate } from './agency.validation.js';

const missing = () => new HttpError(404, 'NOT_FOUND', 'Record not found.');
const stale = () => new HttpError(409, 'STALE_UPDATE', 'This record changed. Reload and try again.');
const invalid = (message: string) => new HttpError(422, 'INVALID_INPUT', message);
const nextTime = (previous: string) => new Date(Math.max(Date.now(), Date.parse(previous) + 1));
const matches = (search: string) => ({ contains: search.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const });
const paging = ({ page, pageSize }: { page: number; pageSize: number }) =>
  ({ skip: (page - 1) * pageSize, take: pageSize });
const summary = {
  id: true, kind: true, status: true, source: true, subject: true, contactName: true, createdAt: true,
} as const;
const settingsFields = {
  id: true, name: true, fullName: true, tagline: true, address: true, phone: true, whatsapp: true, email: true,
  description: true, about: true, privacyPolicy: true, termsAndConditions: true, businessHours: true,
  footerHeading: true, footerMessage: true, contactMessage: true,
  footerMediaId: true, footerMedia: { select: { url: true } },
  planningMediaId: true, planningMedia: { select: { url: true } },
  logoMediaId: true, logoUrl: true, logoMedia: { select: { url: true } }, websiteUrl: true,
  facebookUrl: true, instagramUrl: true, youtubeUrl: true, defaultCurrency: true, defaultTimezone: true,
  updatedAt: true,
} as const;
const transitions: Record<'NEW' | 'CONTACTED' | 'CLOSED', readonly string[]> = {
  NEW: ['CONTACTED', 'CLOSED'], CONTACTED: ['CLOSED'], CLOSED: [],
};

function audit(tx: Prisma.TransactionClient, entityType: string, entityId: string, action: string, actorAdminId?: string) {
  return tx.auditLog.create({ data: { entityType, entityId, action, actorAdminId } });
}

export function createAgencyService(db: PrismaClient) {
  async function createInquiry(input: z.output<typeof inquiryInput> | z.output<typeof assistedInquiry>, actor?: string) {
    return db.$transaction(async (tx) => {
      let customerId = 'existingCustomerId' in input ? input.existingCustomerId : undefined;
      if (customerId) {
        await tx.$queryRaw`SELECT id FROM customers WHERE id = ${customerId}::uuid FOR SHARE`;
        const active = await tx.customer.findFirst({ where: { id: customerId, archivedAt: null, anonymizedAt: null } });
        if (!active) throw invalid('Select an active customer record.');
      } else {
        const customer = await tx.customer.create({
          data: { fullName: input.name, email: input.email, phone: input.phone },
        });
        customerId = customer.id;
        await audit(tx, 'CUSTOMER', customerId, 'CREATE', actor);
      }
      const row = await tx.inquiry.create({ data: {
        kind: 'GENERAL', source: 'source' in input ? input.source : 'WEBSITE', customerId,
        contactName: input.name, contactEmail: input.email, contactPhone: input.phone,
        subject: input.subject || null, message: input.message,
      } });
      await audit(tx, 'INQUIRY', row.id, 'CREATE', actor);
      return row;
    });
  }

  return {
    createInquiry,
    async categoryStatus(id: string, status: 'PUBLISHED' | 'DRAFT', actor: string) {
      try {
        return await db.$transaction(async (tx) => {
          const category = await tx.vehicleCategoryRecord.findUnique({ where: { id } });
          if (!category) throw missing();
          if (category.status === status) return category;
          if (category.status === 'ARCHIVED') throw invalid('This category is archived.');
          if (status === 'DRAFT' && await tx.car.count({ where: { vehicleCategoryId: id, status: 'PUBLISHED' } }))
            throw invalid('Withdraw or move published cars in this category first.');
          const updated = await tx.vehicleCategoryRecord.update({
            where: { id }, data: { status, publishedAt: status === 'PUBLISHED' ? category.publishedAt ?? new Date() : undefined },
          });
          await audit(tx, 'VEHICLE_CATEGORY', id, status === 'PUBLISHED' ? 'PUBLISH' : 'STATUS_CHANGE', actor);
          return updated;
        }, { isolationLevel: 'Serializable' });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') throw stale();
        throw error;
      }
    },
    async submit(input: z.output<typeof inquiryInput>) {
      await createInquiry(input);
      return { received: true as const };
    },
    async inquiries(query: z.output<typeof inquiryFilters>) {
      const search = query.search ? matches(query.search) : undefined;
      const where: Prisma.InquiryWhereInput = {
        status: query.status, createdAt: {
          gte: query.from ? new Date(query.from) : undefined,
          lt: query.to ? new Date(Date.parse(query.to) + 86400000) : undefined,
        },
        OR: search ? [
          { contactName: search }, { contactEmail: search }, { contactPhone: search }, { subject: search },
        ] : undefined,
      };
      const [items, total] = await db.$transaction([
        db.inquiry.findMany({ where, select: summary, ...paging(query),
          orderBy: [{ [query.sort]: query.direction }, { id: 'asc' }] }),
        db.inquiry.count({ where }),
      ], { isolationLevel: 'RepeatableRead' });
      return { items, total, page: query.page, pageSize: query.pageSize };
    },
    async inquiry(id: string) {
      const row = await db.inquiry.findUnique({ where: { id }, include: { customTrip: true } });
      if (!row) throw missing();
      return row;
    },
    async updateInquiry(id: string, input: z.output<typeof inquiryUpdate>, actor: string) {
      return db.$transaction(async (tx) => {
        const current = await tx.inquiry.findUnique({ where: { id } });
        if (!current) throw missing();
        if (current.updatedAt.toISOString() !== input.updatedAt) throw stale();
        if (current.anonymizedAt) throw invalid('This inquiry has been anonymized.');
        const changed = input.status !== undefined && input.status !== current.status;
        if (changed && !transitions[current.status].includes(input.status!)) throw invalid('This status change is unavailable.');
        const updated = await tx.inquiry.updateMany({
          where: { id, updatedAt: current.updatedAt, anonymizedAt: null },
          data: { status: input.status, closedAt: changed && input.status === 'CLOSED' ? new Date() : undefined,
            internalAdminNotes: input.internalAdminNotes, updatedAt: nextTime(input.updatedAt) },
        });
        if (!updated.count) throw stale();
        await audit(tx, 'INQUIRY', id, changed ? 'STATUS_CHANGE' : 'UPDATE', actor);
        return tx.inquiry.findUniqueOrThrow({ where: { id }, include: { customTrip: true } });
      });
    },
    async customers(query: z.output<typeof customerFilters>) {
      const search = query.search ? matches(query.search) : undefined;
      const normalized = query.search?.replace(/[\s().-]/g, '');
      const where: Prisma.CustomerWhereInput = {
        OR: search ? [
          { fullName: search }, { email: search },
          { phone: normalized && /^\+?\d+$/.test(normalized) ? matches(normalized) : search },
        ] : undefined,
      };
      const [items, total] = await db.$transaction([
        db.customer.findMany({ where, ...paging(query), orderBy: [{ [query.sort]: query.direction }, { id: 'asc' }] }),
        db.customer.count({ where }),
      ], { isolationLevel: 'RepeatableRead' });
      return { items, total, page: query.page, pageSize: query.pageSize };
    },
    async customer(id: string) {
      const row = await db.customer.findUnique({ where: { id } });
      if (!row) throw missing();
      return row;
    },
    async history(id: string, kind: 'bookings' | 'inquiries', query: z.output<typeof historyFilters>) {
      return db.$transaction(async (tx) => {
        if (!await tx.customer.findUnique({ where: { id }, select: { id: true } })) throw missing();
        const where = { customerId: id };
        const orderBy = [{ createdAt: 'desc' as const }, { id: 'asc' as const }];
        const items = kind === 'bookings'
          ? await tx.booking.findMany({ where, ...paging(query), orderBy,
              select: { id: true, reference: true, status: true, type: true, createdAt: true } })
          : await tx.inquiry.findMany({ where, ...paging(query), orderBy, select: summary });
        const total = kind === 'bookings' ? await tx.booking.count({ where }) : await tx.inquiry.count({ where });
        return { items, total, page: query.page, pageSize: query.pageSize };
      }, { isolationLevel: 'RepeatableRead' });
    },
    async updateCustomer(id: string, input: z.output<typeof customerUpdate>, actor: string) {
      return db.$transaction(async (tx) => {
        const current = await tx.customer.findUnique({ where: { id } });
        if (!current) throw missing();
        if (current.archivedAt || current.anonymizedAt) throw invalid('This customer record is read-only.');
        const updated = await tx.customer.updateMany({
          where: { id, updatedAt: new Date(input.updatedAt), archivedAt: null, anonymizedAt: null },
          data: { fullName: input.name, phone: input.phone ?? null, email: input.email ?? null,
            updatedAt: nextTime(input.updatedAt) },
        });
        if (!updated.count) throw stale();
        await audit(tx, 'CUSTOMER', id, 'UPDATE', actor);
        return tx.customer.findUniqueOrThrow({ where: { id } });
      });
    },
    async settings() {
      const row = await db.agencySettings.findUnique({ where: { singleton: true }, select: settingsFields });
      if (!row) throw missing();
      return row;
    },
    async updateSettings(input: z.output<typeof settingsUpdate>, actor: string) {
      return db.$transaction(async (tx) => {
        const current = await tx.agencySettings.findUnique({ where: { singleton: true }, select: { id: true } });
        if (!current) throw missing();
        const { updatedAt, logoMediaId, ...fields } = input;
        for (const id of [logoMediaId, fields.footerMediaId, fields.planningMediaId]) {
          if (!id) continue;
          const asset = await tx.mediaAsset.findUnique({ where: { id } });
          if (!asset || asset.deletionPendingAt || !/^image\/(jpeg|png|webp|avif|gif)$/.test(asset.mimeType) || !asset.url.startsWith('https://'))
            throw invalid('Select an image from the media library.');
        }
        const result = await tx.agencySettings.updateMany({
          where: { id: current.id, updatedAt: new Date(updatedAt) },
          data: { ...fields, logoMediaId, logoUrl: logoMediaId === undefined ? undefined : null,
            updatedAt: nextTime(updatedAt), updatedByAdminId: actor },
        });
        if (!result.count) throw stale();
        await audit(tx, 'AGENCY_SETTINGS', current.id, 'UPDATE', actor);
        return tx.agencySettings.findUniqueOrThrow({ where: { id: current.id }, select: settingsFields });
      });
    },
  };
}

export type AgencyService = ReturnType<typeof createAgencyService>;
