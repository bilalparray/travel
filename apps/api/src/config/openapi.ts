import { BRAND_CONFIG } from '@tuktuk/shared';
import { API_PREFIX } from '../constants/api.js';

export const openApiDocument = {
  openapi: '3.0.3',
  info: { title: `${BRAND_CONFIG.name} API`, version: '1.0.0' },
  paths: {
    [`${API_PREFIX}/health`]: {
      get: {
        summary: 'Check API liveness',
        responses: {
          200: {
            description: 'The API process is responding',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['status'],
                  properties: { status: { type: 'string', enum: ['ok'] } },
                },
              },
            },
          },
        },
      },
    },
  },
};
