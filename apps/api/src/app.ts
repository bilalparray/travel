import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import type { AuthConfig } from './config/auth.js';
import { openApiDocument } from './config/openapi.js';
import { API_PREFIX } from './constants/api.js';
import { apiRouter } from './routes/api.routes.js';
import { handleError } from './errors/http-error.js';
import type { AuthRepository } from './modules/auth/auth.repository.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import type { DestinationRepository } from './modules/destinations/destination.repository.js';
import { createDestinationRouter } from './modules/destinations/destination.routes.js';
import { createMediaRouter } from './modules/media/media.routes.js';
import { createPackageRouter } from './modules/packages/package.routes.js';
import type { PackageRepository } from './modules/packages/package.repository.js';
import { createHotelRouter } from './modules/hotels/hotel.routes.js';
import type { HotelRepository } from './modules/hotels/hotel.repository.js';

export function createApp(
  auth?: { config: AuthConfig; repository: AuthRepository },
  destinations?: DestinationRepository,
  media?: Parameters<typeof createMediaRouter>[2],
  packages?: PackageRepository,
  hotels?: HotelRepository,
) {
  const app = express();
  app.disable('x-powered-by');
  const adminOrigins = auth?.config.AUTH_ALLOWED_ORIGINS ?? [env.ADMIN_URL];
  const authPath = `${API_PREFIX}/auth`;
  const destinationsPath = `${API_PREFIX}/admin/destinations`;
  const mediaPath = `${API_PREFIX}/admin/media`;
  const packagesPath = `${API_PREFIX}/admin/packages`;
  const hotelsPath = `${API_PREFIX}/admin/hotels`;
  const publicOrigins = [env.WEBSITE_URL, ...adminOrigins];
  app.use(
    cors<express.Request>((request, next) => {
      const path = request.path.toLowerCase();
      const isAdmin = [authPath, destinationsPath, mediaPath, packagesPath, hotelsPath].some(
        (base) => path === base || path.startsWith(base + '/'),
      );
      next(null, { origin: isAdmin ? adminOrigins : publicOrigins, credentials: true });
    }),
  );
  app.use(cookieParser());
  if (auth && packages)
    app.use(packagesPath, createPackageRouter(auth.config, auth.repository, packages));
  if (auth && hotels) app.use(hotelsPath, createHotelRouter(auth.config, auth.repository, hotels));
  app.use(destinationsPath, express.json({ limit: '384kb' }));
  app.use(express.json({ limit: '16kb' }));
  app.get(`${API_PREFIX}/openapi.json`, (_request, response) => response.json(openApiDocument));
  app.use(`${API_PREFIX}/docs`, swaggerUi.serve, swaggerUi.setup(openApiDocument));
  app.use(API_PREFIX, apiRouter);
  if (auth) app.use(authPath, createAuthRouter(auth.config, auth.repository));
  if (auth && destinations) {
    app.use(destinationsPath, createDestinationRouter(auth.config, auth.repository, destinations));
  }
  if (auth && media) app.use(mediaPath, createMediaRouter(auth.config, auth.repository, media));
  app.use(handleError);
  return app;
}
