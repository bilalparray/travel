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
).listen(env.PORT, () => {
  console.info(`API listening on port ${env.PORT}`);
});
