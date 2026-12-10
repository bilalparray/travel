import { Router } from 'express';
import type { AuthConfig } from '../../config/auth.js';
import {
  adminRequestProtection,
  requireAdmin,
  requireAdminRole,
} from '../../middleware/admin-auth.js';
import { createCookies } from '../auth/auth.cookies.js';
import type { AuthRepository } from '../auth/auth.repository.js';
import { createAuthService } from '../auth/auth.service.js';
import { createDestinationController } from './destination.controller.js';
import type { DestinationRepository } from './destination.repository.js';
import { createDestinationService } from './destination.service.js';

export function createDestinationRouter(
  config: AuthConfig,
  auth: AuthRepository,
  repository: DestinationRepository,
) {
  const router = Router();
  const controller = createDestinationController(createDestinationService(repository));
  const owner = requireAdminRole('OWNER');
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
  router.get('/:id/gallery', controller.gallery);
  router.post('/', owner, controller.create);
  router.patch('/:id', owner, controller.update);
  router.patch('/:id/status', owner, controller.changeStatus);
  return router;
}
