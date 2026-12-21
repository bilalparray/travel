import { Router, json } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { AuthConfig } from '../../config/auth.js';
import type { AuthRepository } from '../auth/auth.repository.js';
import { createAuthService } from '../auth/auth.service.js';
import { createCookies } from '../auth/auth.cookies.js';
import { adminRequestProtection, requireAdmin, requireAdminRole } from '../../middleware/admin-auth.js';
import { authenticationRequired, HttpError } from '../../errors/http-error.js';
import { parse } from '../../errors/validation.js';

const inputSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(80),
  rating: z.int().min(1).max(5),
  comment: z.string().trim().min(3).max(2000),
});
const status = z.enum(['PENDING', 'APPROVED', 'HIDDEN']);
const page = z.string().regex(/^[1-9]\d{0,3}$/).transform(Number).default(1);
const publicFields = { id: true, displayName: true, rating: true, comment: true, createdAt: true } as const;
const adminFields = { ...publicFields, status: true, updatedAt: true } as const;
const orderBy = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
const pageSize = 12;

export function createPublicReviewRouter(db: PrismaClient, origin: string) {
  const router = Router();
  const attempts = new Map<string, number>();
  let windowEnd = 0;
  let total = 0;
  router.get('/', async (req, res) => {
    const query = parse(z.strictObject({ page }), req.query);
    const where = { status: 'APPROVED' as const };
    const [items, count] = await db.$transaction([
      db.agencyReview.findMany({ where, select: publicFields, orderBy, skip: (query.page - 1) * pageSize, take: pageSize }),
      db.agencyReview.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    res.json({ items, total: count, page: query.page, pageSize });
  });
  router.post('/', (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    if (req.get('Origin') && req.get('Origin') !== origin) throw new HttpError(403, 'REVIEW_ORIGIN', 'Submit reviews from the website.');
    if (!req.is('application/json')) throw new HttpError(415, 'REVIEW_CONTENT_TYPE', 'Use a JSON review request.');
    const now = Date.now();
    if (now >= windowEnd) { attempts.clear(); total = 0; windowEnd = now + 60000; }
    const ip = req.ip ?? 'unknown';
    const count = attempts.get(ip) ?? 0;
    if (count >= 5 || total >= 80) {
      res.set('Retry-After', String(Math.ceil((windowEnd - now) / 1000)));
      throw new HttpError(429, 'REVIEW_RATE_LIMIT', 'Too many attempts. Try again later.');
    }
    attempts.set(ip, count + 1);
    total++;
    next();
  }, json({ limit: '12kb', inflate: false }), async (req, res) => {
    const input = parse(inputSchema, req.body);
    const submissionKey = parse(z.uuid(), req.get('Idempotency-Key'));
    await db.$transaction(async tx => {
      // The unique key and conflict-safe insert serialize simultaneous retries.
      await tx.agencyReview.createMany({ data: { ...input, submissionKey }, skipDuplicates: true });
      const row = await tx.agencyReview.findUniqueOrThrow({ where: { submissionKey } });
      if (row.displayName !== input.displayName || row.rating !== input.rating || row.comment !== input.comment)
        throw new HttpError(409, 'REVIEW_DUPLICATE_KEY', 'This submission key belongs to a different review.');
    });
    res.status(201).json({ received: true });
  });
  return router;
}

export function createAdminReviewRouter(db: PrismaClient, config: AuthConfig, auth: AuthRepository) {
  const router = Router();
  router.use(adminRequestProtection(config), requireAdmin(createAuthService(config, auth), createCookies(config).names.access),
    requireAdminRole('OWNER'), json({ limit: '4kb', inflate: false }));
  router.get('/', async (req, res) => {
    const query = parse(z.strictObject({ page, status: status.optional(), search: z.string().trim().max(100).optional() }), req.query);
    const where = { status: query.status, ...(query.search ? { OR: [
      { displayName: { contains: query.search, mode: 'insensitive' as const } },
      { comment: { contains: query.search, mode: 'insensitive' as const } },
    ] } : {}) };
    const [items, total] = await db.$transaction([
      db.agencyReview.findMany({ where, select: adminFields, orderBy, skip: (query.page - 1) * pageSize, take: pageSize }),
      db.agencyReview.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    res.json({ items, total, page: query.page, pageSize });
  });
  router.patch('/:id', async (req, res) => {
    if (!req.admin) throw authenticationRequired();
    const actorAdminId = req.admin.id;
    const id = parse(z.uuid(), req.params.id);
    const input = parse(z.strictObject({ status: z.enum(['APPROVED', 'HIDDEN']), updatedAt: z.iso.datetime({ precision: 3 }) }), req.body);
    const row = await db.$transaction(async tx => {
      const result = await tx.agencyReview.updateMany({ where: { id, updatedAt: new Date(input.updatedAt) },
        data: { status: input.status, updatedAt: new Date(Math.max(Date.now(), Date.parse(input.updatedAt) + 1)) } });
      if (!result.count) throw new HttpError(409, 'STALE_UPDATE', 'The review changed. Reload and try again.');
      await tx.auditLog.create({ data: { entityType: 'AGENCY_REVIEW', entityId: id,
        action: input.status === 'APPROVED' ? 'PUBLISH' : 'STATUS_CHANGE', actorAdminId } });
      return tx.agencyReview.findUniqueOrThrow({ where: { id }, select: adminFields });
    });
    res.json(row);
  });
  return router;
}
