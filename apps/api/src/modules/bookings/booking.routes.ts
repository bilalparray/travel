import { createHash } from 'node:crypto';
import { Router, json, type Request } from 'express';
import { z } from 'zod';
import type { AuthConfig } from '../../config/auth.js';
import { HttpError, authenticationRequired } from '../../errors/http-error.js';
import { parse } from '../../errors/validation.js';
import { adminRequestProtection, requireAdmin, requireAdminRole } from '../../middleware/admin-auth.js';
import { createCookies } from '../auth/auth.cookies.js';
import type { AuthRepository } from '../auth/auth.repository.js';
import { createAuthService } from '../auth/auth.service.js';
import type { BookingService } from './booking.service.js';
import { adminBookingSchema, bookingConfirmSchema, bookingFiltersSchema, bookingTransitionSchema,
  bookingTrackingSchema, bookingUpdateSchema, publicBookingSchema } from './booking.validation.js';

const id = (req: Request) => parse(z.uuid(), req.params['id']);
function actor(req: Request) {
  if (!req.admin) throw authenticationRequired();
  return req.admin.id;
}

export function createAdminBookingRouter(config: AuthConfig, auth: AuthRepository, service: BookingService) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  router.use(adminRequestProtection(config),
    requireAdmin(createAuthService(config, auth), createCookies(config).names.access),
    requireAdminRole('OWNER'), json({ limit: '16kb', inflate: false }));
  router.get('/', async (req, res) => { res.json(await service.list(parse(bookingFiltersSchema, req.query))); });
  router.get('/:id', async (req, res) => { res.json(await service.detail(id(req))); });
  router.get('/:id/history', async (req, res) => { res.json(await service.history(id(req))); });
  router.post('/', async (req, res) => { res.status(201).json(await service.create(parse(adminBookingSchema, req.body), actor(req))); });
  router.patch('/:id', async (req, res) => { res.json(await service.update(id(req), parse(bookingUpdateSchema, req.body), actor(req))); });
  router.patch('/:id/status', async (req, res) => { res.json(await service.status(id(req), parse(bookingTransitionSchema, req.body), actor(req))); });
  router.post('/:id/confirm', async (req, res) => { res.json(await service.confirm(id(req), parse(bookingConfirmSchema, req.body), actor(req))); });
  return router;
}

export function createPublicBookingRouter(websiteOrigin: string, service: BookingService) {
  const router = Router();
  const body = json({ limit: '8kb', inflate: false });
  const clients = new Map<string, number>();
  const submissions = new Map<string, {
    expires: number; fingerprint: string; result: ReturnType<BookingService['submit']>;
  }>();
  let windowEnd = 0;
  let total = 0;
  let inFlight = 0;
  router.post(['/', '/track'], (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Robots-Tag', 'noindex');
    if (req.headers.origin && req.headers.origin !== websiteOrigin)
      throw new HttpError(403, 'BOOKING_ORIGIN', 'Booking requests must originate from the website.');
    if (!req.is('application/json'))
      throw new HttpError(415, 'BOOKING_CONTENT_TYPE', 'Use a JSON booking request.');
    const now = Date.now();
    if (now >= windowEnd) {
      clients.clear();
      total = 0;
      windowEnd = now + 60000;
    }
    const ip = req.ip ?? 'unknown';
    const count = clients.get(ip) ?? 0;
    if (count >= 8 || total >= 120) {
      res.set('Retry-After', String(Math.ceil((windowEnd - now) / 1000)));
      throw new HttpError(429, 'BOOKING_RATE_LIMIT', 'Too many booking attempts. Try again shortly.');
    }
    clients.set(ip, count + 1);
    total++;
    next();
  }, body);
  router.post('/track', async (req, res) => {
    const { reference, phone } = parse(bookingTrackingSchema, req.body);
    res.json(await service.track(reference, phone));
  });
  router.post('/', async (req, res) => {
    const input = parse(publicBookingSchema, req.body);
    const key = parse(z.uuid(), req.get('Idempotency-Key'));
    const now = Date.now();
    for (const [oldKey, value] of submissions) {
      if (value.expires <= now) submissions.delete(oldKey);
    }
    const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const existing = submissions.get(key);
    if (existing && existing.fingerprint !== fingerprint)
      throw new HttpError(409, 'BOOKING_DUPLICATE_KEY', 'This submission token was used for different details.');
    if (existing) {
      res.status(201).json(await existing.result);
      return;
    }
    if (inFlight >= 12) {
      res.set('Retry-After', '5');
      throw new HttpError(429, 'BOOKING_BUSY', 'Booking requests are busy. Please try again shortly.');
    }
    inFlight++;
    const entry = { expires: Infinity, fingerprint, result: service.submit(input) };
    submissions.set(key, entry);
    try {
      const result = await entry.result;
      entry.expires = Date.now() + 10 * 60000;
      res.status(201).json(result);
    } catch (error) {
      submissions.delete(key);
      throw error;
    } finally {
      inFlight--;
    }
  });
  return router;
}
