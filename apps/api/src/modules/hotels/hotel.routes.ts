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
import { createHotelController } from './hotel.controller.js';
import type { HotelRepository } from './hotel.repository.js';
import { createHotelService } from './hotel.service.js';

export function createHotelRouter(
  config: AuthConfig,
  auth: AuthRepository,
  repository: HotelRepository,
) {
  const router = Router();
  const controller = createHotelController(createHotelService(repository));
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
  router.get('/amenities', controller.amenities);
  router.get('/:hotelId', controller.get);
  router.post('/', owner, body, controller.create);
  router.patch('/:hotelId', owner, body, controller.update);
  router.patch('/:hotelId/status', owner, body, controller.status);
  router.get('/:hotelId/rooms', controller.listRooms);
  router.get('/:hotelId/rooms/:roomId', controller.getRoom);
  router.post('/:hotelId/rooms', owner, body, controller.createRoom);
  router.patch('/:hotelId/rooms/:roomId', owner, body, controller.updateRoom);
  router.patch('/:hotelId/rooms/:roomId/status', owner, body, controller.roomStatus);
  return router;
}
