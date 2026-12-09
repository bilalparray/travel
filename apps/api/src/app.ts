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

export function createApp(auth?: { config: AuthConfig; repository: AuthRepository }) {
  const app = express();
  app.disable('x-powered-by');
  const adminOrigins = auth?.config.AUTH_ALLOWED_ORIGINS ?? [env.ADMIN_URL];
  const authPath = `${API_PREFIX}/auth`;
  const publicOrigins = [env.WEBSITE_URL, ...adminOrigins];
  app.use(
    cors<express.Request>((request, next) => {
      const path = request.path.toLowerCase();
      const isAuth = path === authPath || path.startsWith(authPath + '/');
      next(null, { origin: isAuth ? adminOrigins : publicOrigins, credentials: true });
    }),
  );
  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser());
  app.get(`${API_PREFIX}/openapi.json`, (_request, response) => response.json(openApiDocument));
  app.use(`${API_PREFIX}/docs`, swaggerUi.serve, swaggerUi.setup(openApiDocument));
  app.use(API_PREFIX, apiRouter);
  if (auth) app.use(authPath, createAuthRouter(auth.config, auth.repository));
  app.use(handleError);
  return app;
}
