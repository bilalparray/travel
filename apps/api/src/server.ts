import { createApp } from './app.js';
import { loadAuthConfig } from './config/auth.js';
import { env } from './config/env.js';
import { createPrismaClient } from './database/prisma.js';
import { createAuthRepository } from './modules/auth/auth.repository.js';

const config = loadAuthConfig();
const repository = createAuthRepository(createPrismaClient());
createApp({ config, repository }).listen(env.PORT, () => {
  console.info(`API listening on port ${env.PORT}`);
});
