import { json, Router, type Request } from 'express';
import { z } from 'zod';
import type { AuthConfig } from '../../config/auth.js';
import { authenticationRequired } from '../../errors/http-error.js';
import { parse } from '../../errors/validation.js';
import { adminRequestProtection, requireAdmin, requireAdminRole } from '../../middleware/admin-auth.js';
import { createCookies } from '../auth/auth.cookies.js';
import type { AuthRepository } from '../auth/auth.repository.js';
import { createAuthService } from '../auth/auth.service.js';
import type { HomepageService } from './homepage.service.js';
import { contentInput, contentKind, contentQuery, homepageGalleryInput, homepageSettingsInput } from './homepage.validation.js';

const actor = (request: Request) => {
  if (!request.admin) throw authenticationRequired();
  return request.admin.id;
};

export function createHomepageRouter(config: AuthConfig, auth: AuthRepository, service: HomepageService) {
  const router = Router();
  router.use((_request, response, next) => {
    response.set('Cache-Control', 'private, no-store');
    next();
  }, adminRequestProtection(config), requireAdmin(createAuthService(config, auth), createCookies(config).names.access),
  requireAdminRole('OWNER'), json({ limit: '32kb', inflate: false }));
  router.get('/settings', async (_request, response) => { response.json(await service.settings()); });
  router.patch('/settings', async (request, response) => {
    response.json(await service.updateSettings(parse(homepageSettingsInput, request.body), actor(request)));
  });
  router.patch('/gallery', async (request, response) => {
    response.json(await service.updateGallery(parse(homepageGalleryInput, request.body), actor(request)));
  });
  router.get('/content/:kind', async (request, response) => {
    response.json(await service.list(parse(contentKind, request.params['kind']), parse(contentQuery, request.query)));
  });
  router.post('/content', async (request, response) => {
    response.status(201).json(await service.save(parse(contentInput, request.body), actor(request)));
  });
  router.patch('/content/:id', async (request, response) => {
    response.json(await service.save(parse(contentInput, request.body), actor(request), parse(z.uuid(), request.params['id'])));
  });
  return router;
}
