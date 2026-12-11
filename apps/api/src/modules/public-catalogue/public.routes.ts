import { Router } from 'express';
import { HttpError } from '../../errors/http-error.js';
import { parse } from '../../errors/validation.js';
import type { PublicRepository } from './public.repository.js';
import { createPublicService } from './public.service.js';
import {
  emptyQuery,
  kindSchema,
  listSchema,
  sitemapSchema,
  slugSchema,
} from './public.validation.js';

export function createPublicRouter(repository: PublicRepository) {
  const router = Router();
  const service = createPublicService(repository);
  const clients = new Map<string, number>();
  let windowEnd = 0;
  let total = 0;
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const now = Date.now();
    if (now >= windowEnd) {
      clients.clear();
      total = 0;
      windowEnd = now + 60000;
    }
    const key = req.ip ?? 'unknown';
    const count = (clients.get(key) ?? 0) + 1;
    if (count > 600 || total >= 6000) {
      res.set('Retry-After', String(Math.ceil((windowEnd - now) / 1000)));
      next(
        new HttpError(
          429,
          'PUBLIC_RATE_LIMIT',
          'Too many catalogue requests. Please try again shortly.',
        ),
      );
      return;
    }
    clients.set(key, count);
    total++;
    next();
  });
  router.get('/settings', async (req, res) => {
    parse(emptyQuery, req.query);
    res.json(await service.settings());
  });
  router.get('/home', async (req, res) => {
    parse(emptyQuery, req.query);
    res.json(await service.home());
  });
  router.get('/sitemap', async (req, res) => {
    const { kind, after } = parse(sitemapSchema, req.query);
    res.json(await service.sitemap(kind, after));
  });
  router.get('/:kind', async (req, res) => {
    const kind = parse(kindSchema, req.params.kind);
    res.json(await service.list(kind, parse(listSchema[kind], req.query)));
  });
  router.get('/:kind/:slug', async (req, res) => {
    parse(emptyQuery, req.query);
    res.json(
      await service.details(parse(kindSchema, req.params.kind), parse(slugSchema, req.params.slug)),
    );
  });
  return router;
}
