import { createApp } from './app.js';
import { loadAuthConfig } from './config/auth.js';
import { env } from './config/env.js';
import { createPrismaClient } from './database/prisma.js';
import { createAuthRepository } from './modules/auth/auth.repository.js';
import { createDestinationRepository } from './modules/destinations/destination.repository.js';
import { loadMediaConfig } from './modules/media/media.config.js';
import { createMediaRepository } from './modules/media/media.repository.js';
import { createImageKitProvider } from './modules/media/imagekit.provider.js';
import { createPackageRepository } from './modules/packages/package.repository.js';
import { createHotelRepository } from './modules/hotels/hotel.repository.js';
import { createCarRepository } from './modules/cars/car.repository.js';
import { createPublicRepository } from './modules/public-catalogue/public.repository.js';
import { createBookingService } from './modules/bookings/booking.service.js';
import { createAgencyService } from './modules/agency/agency.service.js';
import { createHomepageService } from './modules/homepage/homepage.service.js';

const config = loadAuthConfig();
const prisma = createPrismaClient();
const repository = createAuthRepository(prisma);
const mediaConfig = loadMediaConfig();
createApp(
  { config, repository },
  createDestinationRepository(prisma),
  {
    config: mediaConfig,
    repository: createMediaRepository(prisma),
    provider: createImageKitProvider(mediaConfig),
  },
  createPackageRepository(prisma),
  createHotelRepository(prisma),
  createCarRepository(prisma),
  createPublicRepository(prisma),
  createBookingService(prisma),
  createAgencyService(prisma),
  createHomepageService(prisma),
).listen(env.PORT, () => {
  console.info(`API listening on port ${env.PORT}`);
});
