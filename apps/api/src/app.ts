import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import type { AuthConfig } from './config/auth.js';
import { openApiDocument } from './config/openapi.js';
import { API_PREFIX } from './constants/api.js';
import { apiRouter } from './routes/api.routes.js';
import { handleError, HttpError } from './errors/http-error.js';
import type { AuthRepository } from './modules/auth/auth.repository.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import type { DestinationRepository } from './modules/destinations/destination.repository.js';
import { createDestinationRouter } from './modules/destinations/destination.routes.js';
import { createMediaRouter } from './modules/media/media.routes.js';
import { createPackageRouter } from './modules/packages/package.routes.js';
import type { PackageRepository } from './modules/packages/package.repository.js';
import { createHotelRouter } from './modules/hotels/hotel.routes.js';
import type { HotelRepository } from './modules/hotels/hotel.repository.js';
import { createCarRouter } from './modules/cars/car.routes.js';
import type { CarRepository } from './modules/cars/car.repository.js';
import { createPublicRouter } from './modules/public-catalogue/public.routes.js';
import type { PublicRepository } from './modules/public-catalogue/public.repository.js';
import { createAdminBookingRouter, createPublicBookingRouter } from './modules/bookings/booking.routes.js';
import type { BookingService } from './modules/bookings/booking.service.js';
import { createAdminAgencyRouter, createPublicInquiryRouter } from './modules/agency/agency.routes.js';
import type { AgencyService } from './modules/agency/agency.service.js';
import { createHomepageRouter } from './modules/homepage/homepage.routes.js';
import type { HomepageService } from './modules/homepage/homepage.service.js';
import { createAdminReviewRouter, createPublicReviewRouter } from './modules/reviews/review.routes.js';
import type { PrismaClient } from './generated/prisma/client.js';

export function createApp(
  auth?: { config: AuthConfig; repository: AuthRepository },
  destinations?: DestinationRepository,
  media?: Parameters<typeof createMediaRouter>[2],
  packages?: PackageRepository,
  hotels?: HotelRepository,
  cars?: CarRepository,
  catalogue?: PublicRepository,
  bookings?: BookingService,
  agency?: AgencyService,
  homepage?: HomepageService,
  readiness?: () => Promise<boolean>,
  reviews?: PrismaClient,
) {
  const app = express();
  app.disable('x-powered-by');
  if (env.TRUSTED_PROXIES.length) app.set('trust proxy', env.TRUSTED_PROXIES);
  app.use((_request, response, next) => {
    response.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Cache-Control': 'no-store',
    });
    next();
  });
  const adminOrigins = auth?.config.AUTH_ALLOWED_ORIGINS ?? [env.ADMIN_URL];
  const authPath = `${API_PREFIX}/auth`;
  const destinationsPath = `${API_PREFIX}/admin/destinations`;
  const mediaPath = `${API_PREFIX}/admin/media`;
  const packagesPath = `${API_PREFIX}/admin/packages`;
  const hotelsPath = `${API_PREFIX}/admin/hotels`;
  const carsPath = `${API_PREFIX}/admin/cars`;
  const bookingsPath = `${API_PREFIX}/admin/bookings`;
  const publicOrigins = [env.WEBSITE_URL, ...adminOrigins];
  app.use(
    cors<express.Request>((request, next) => {
      const path = request.path.toLowerCase();
      const isAdmin = [authPath, `${API_PREFIX}/admin`].some(
        (base) => path === base || path.startsWith(base + '/'),
      );
      next(null, { origin: isAdmin ? adminOrigins : publicOrigins, credentials: true });
    }),
  );
  app.use(cookieParser());
  if (reviews) {
    app.use(`${API_PREFIX}/public/reviews`, createPublicReviewRouter(reviews, env.WEBSITE_URL));
    if (auth) app.use(`${API_PREFIX}/admin/reviews`, createAdminReviewRouter(reviews, auth.config, auth.repository));
  }
  if (auth && homepage) app.use(`${API_PREFIX}/admin/website`, createHomepageRouter(auth.config, auth.repository, homepage));
  if (agency) {
    app.use(`${API_PREFIX}/public/inquiries`, createPublicInquiryRouter(new URL(env.WEBSITE_URL).origin, agency),
      (_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'Endpoint not found.')));
    if (auth) app.use(`${API_PREFIX}/admin`, createAdminAgencyRouter(auth.config, auth.repository, agency));
  }
  if (bookings) {
    app.use(`${API_PREFIX}/public/bookings`, createPublicBookingRouter(new URL(env.WEBSITE_URL).origin, bookings),
      (_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'Endpoint not found.')));
    if (auth) app.use(bookingsPath, createAdminBookingRouter(auth.config, auth.repository, bookings));
  }
  if (catalogue) app.use(`${API_PREFIX}/public`, createPublicRouter(catalogue));
  if (auth && packages)
    app.use(packagesPath, createPackageRouter(auth.config, auth.repository, packages));
  if (auth && hotels) app.use(hotelsPath, createHotelRouter(auth.config, auth.repository, hotels));
  if (auth && cars) app.use(carsPath, createCarRouter(auth.config, auth.repository, cars));
  app.use(destinationsPath, express.json({ limit: '384kb' }));
  app.use(express.json({ limit: '16kb' }));
  if (env.NODE_ENV !== 'production') {
    app.get(`${API_PREFIX}/openapi.json`, (_request, response) => response.json(openApiDocument));
    app.use(`${API_PREFIX}/docs`, swaggerUi.serve, swaggerUi.setup(openApiDocument));
  }
  app.use(API_PREFIX, apiRouter);
  app.get(`${API_PREFIX}/ready`, async (_request, response) => {
    let ready = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      ready = readiness ? await Promise.race([
        readiness(),
        new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), 5000); }),
      ]) : false;
    } catch { /* Do not expose database errors. */ }
    finally { clearTimeout(timer); }
    response.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable' });
  });
  if (auth) app.use(authPath, createAuthRouter(auth.config, auth.repository));
  if (auth && destinations) {
    app.use(destinationsPath, createDestinationRouter(auth.config, auth.repository, destinations));
  }
  if (auth && media) app.use(mediaPath, createMediaRouter(auth.config, auth.repository, media));
  app.use((_request, _response, next) => next(new HttpError(404, 'NOT_FOUND', 'Endpoint not found.')));
  app.use(handleError);
  return app;
}
