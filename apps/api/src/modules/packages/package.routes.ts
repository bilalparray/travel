import { Router, json } from 'express';
import type { AuthConfig } from '../../config/auth.js';
import {
  adminRequestProtection,
  requireAdmin,
  requireAdminRole,
} from '../../middleware/admin-auth.js';
import { createCookies } from '../auth/auth.cookies.js';
import type { AuthRepository } from '../auth/auth.repository.js';
import { createAuthService } from '../auth/auth.service.js';
import { createPackageController } from './package.controller.js';
import type { PackageRepository } from './package.repository.js';
import { createPackageService } from './package.service.js';

export function createPackageRouter(
  config: AuthConfig,
  auth: AuthRepository,
  repository: PackageRepository,
) {
  const router = Router();
  const controller = createPackageController(createPackageService(repository));
  const owner = requireAdminRole('OWNER');
  const body = json({ limit: '4mb' });
  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  router.use(
    adminRequestProtection(config),
    requireAdmin(createAuthService(config, auth), createCookies(config).names.access),
  );
  router.get('/', controller.list);
  router.get('/:id', controller.get);
  router.post('/', owner, body, controller.create);
  router.patch('/:id', owner, body, controller.update);
  router.patch('/:id/status', owner, body, controller.status);
  return router;
}
