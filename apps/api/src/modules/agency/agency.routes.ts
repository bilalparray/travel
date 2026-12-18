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
import type { AgencyService } from './agency.service.js';
import { assistedInquiry, customerFilters, customerUpdate, historyFilters, inquiryFilters,
  inquiryInput, inquiryUpdate, settingsUpdate } from './agency.validation.js';

const id = (req: Request) => parse(z.uuid(), req.params['id']);
const actor = (req: Request) => {
  if (!req.admin) throw authenticationRequired();
  return req.admin.id;
};

export function createAdminAgencyRouter(config: AuthConfig, auth: AuthRepository, service: AgencyService) {
  const router = Router();
  router.use(['/inquiries', '/customers', '/settings', '/vehicle-categories'], (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  }, adminRequestProtection(config),
  requireAdmin(createAuthService(config, auth), createCookies(config).names.access),
  requireAdminRole('OWNER'));
  router.use('/settings', json({ limit: '384kb', inflate: false }));
  router.use(['/inquiries', '/customers', '/vehicle-categories'], json({ limit: '24kb', inflate: false }));
  router.get('/inquiries', async (req, res) => { res.json(await service.inquiries(parse(inquiryFilters, req.query))); });
  router.post('/inquiries', async (req, res) => {
    res.status(201).json(await service.createInquiry(parse(assistedInquiry, req.body), actor(req)));
  });
  router.get('/inquiries/:id', async (req, res) => { res.json(await service.inquiry(id(req))); });
  router.patch('/inquiries/:id', async (req, res) => {
    res.json(await service.updateInquiry(id(req), parse(inquiryUpdate, req.body), actor(req)));
  });
  router.get('/customers', async (req, res) => { res.json(await service.customers(parse(customerFilters, req.query))); });
  router.get('/customers/:id', async (req, res) => { res.json(await service.customer(id(req))); });
  router.get('/customers/:id/bookings', async (req, res) => {
    res.json(await service.history(id(req), 'bookings', parse(historyFilters, req.query)));
  });
  router.get('/customers/:id/inquiries', async (req, res) => {
    res.json(await service.history(id(req), 'inquiries', parse(historyFilters, req.query)));
  });
  router.patch('/customers/:id', async (req, res) => {
    res.json(await service.updateCustomer(id(req), parse(customerUpdate, req.body), actor(req)));
  });
  router.get('/settings', async (_req, res) => { res.json(await service.settings()); });
  router.patch('/settings', async (req, res) => {
    res.json(await service.updateSettings(parse(settingsUpdate, req.body), actor(req)));
  });
  router.patch('/vehicle-categories/:id/status', async (req, res) => {
    const { status } = parse(z.strictObject({ status: z.enum(['PUBLISHED', 'DRAFT']) }), req.body);
    res.json(await service.categoryStatus(id(req), status, actor(req)));
  });
  return router;
}

export function createPublicInquiryRouter(origin: string, service: AgencyService) {
  const router = Router();
  const clients = new Map<string, number>();
  const submissions = new Map<string, {
    expires: number; fingerprint: string; result: ReturnType<AgencyService['submit']>;
  }>();
  let windowEnd = 0;
  let total = 0;
  let inFlight = 0;
  router.post('/', (req, res, next) => {
    res.set('Cache-Control', 'private, no-store').set('X-Robots-Tag', 'noindex');
    if (req.get('Origin') && req.get('Origin') !== origin)
      throw new HttpError(403, 'INQUIRY_ORIGIN', 'Submit inquiries from the website.');
    if (!req.is('application/json')) throw new HttpError(415, 'INQUIRY_CONTENT_TYPE', 'Use a JSON inquiry request.');
    const now = Date.now();
    if (now >= windowEnd) {
      clients.clear();
      total = 0;
      windowEnd = now + 60000;
    }
    const ip = req.ip ?? 'unknown';
    const attempts = clients.get(ip) ?? 0;
    if (attempts >= 8 || total >= 120) {
      res.set('Retry-After', String(Math.ceil((windowEnd - now) / 1000)));
      throw new HttpError(429, 'INQUIRY_RATE_LIMIT', 'Too many inquiry attempts. Try again shortly.');
    }
    clients.set(ip, attempts + 1);
    total++;
    next();
  }, json({ limit: '8kb', inflate: false }), async (req, res) => {
    const input = parse(inquiryInput, req.body);
    const key = parse(z.uuid(), req.get('Idempotency-Key'));
    const now = Date.now();
    for (const [token, entry] of submissions) {
      if (entry.expires <= now) submissions.delete(token);
    }
    const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const existing = submissions.get(key);
    if (existing && existing.fingerprint !== fingerprint)
      throw new HttpError(409, 'INQUIRY_DUPLICATE_KEY', 'This submission token was used for different details.');
    if (existing) {
      res.status(201).json(await existing.result);
      return;
    }
    if (inFlight >= 12) {
      res.set('Retry-After', '5');
      throw new HttpError(429, 'INQUIRY_BUSY', 'Inquiries are busy. Try again shortly.');
    }
    inFlight++;
    const entry = { expires: Infinity, fingerprint, result: service.submit(input) };
    submissions.set(key, entry);
    try {
      const result = await entry.result;
      entry.expires = Date.now() + 600000;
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
