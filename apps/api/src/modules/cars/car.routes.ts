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
import { createCarController } from './car.controller.js';
import type { CarRepository } from './car.repository.js';
import { createCarService } from './car.service.js';

export function createCarRouter(
  config: AuthConfig,
  auth: AuthRepository,
  repository: CarRepository,
) {
  const router = Router();
  const controller = createCarController(createCarService(repository));
  const owner = requireAdminRole('OWNER');
  const body = json({ limit: '512kb' });
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(
    adminRequestProtection(config),
    requireAdmin(createAuthService(config, auth), createCookies(config).names.access),
  );
  router.get('/', controller.list);
  router.get('/categories', controller.categories);
  router.get('/:id', controller.get);
  router.post('/', owner, body, controller.create);
  router.patch('/:id', owner, body, controller.update);
  router.patch('/:id/status', owner, body, controller.status);
  return router;
}
