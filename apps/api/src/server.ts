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
let shuttingDown = false;
const server = createApp(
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
  async () => {
    if (shuttingDown) return false;
    // Select known current model columns as well as confirming a usable owner.
    const [settings, owner, homepage] = await Promise.all([
      prisma.agencySettings.findUnique({ where: { singleton: true }, select: { id: true, footerMediaId: true } }),
      prisma.adminAccount.findFirst({ where: { role: 'OWNER', disabledAt: null }, select: { id: true } }),
      prisma.homepageSettings.findUnique({ where: { singleton: true }, select: { id: true } }),
    ]);
    return !!settings && !!owner && !!homepage;
  },
  prisma,
).listen(env.PORT, env.HOST, () => {
  console.info(`API listening on port ${env.PORT}`);
});

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  const deadline = setTimeout(() => {
    server.closeAllConnections();
    process.exitCode = 1;
  }, 30_000);
  deadline.unref();
  server.close(async error => {
    clearTimeout(deadline);
    try { await prisma.$disconnect(); } catch { process.exitCode = 1; }
    if (error) process.exitCode = 1;
  });
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
