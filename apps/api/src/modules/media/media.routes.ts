import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { MEDIA_UPLOAD_CONCURRENCY, externalImageUrl, MEDIA_IMAGE_TYPES } from '@tuktuk/shared';
import type { AuthConfig } from '../../config/auth.js';
import { authenticationRequired, HttpError } from '../../errors/http-error.js';
import { Prisma } from '../../generated/prisma/client.js';
import {
  adminRequestProtection,
  requireAdmin,
  requireAdminRole,
} from '../../middleware/admin-auth.js';
import { createCookies } from '../auth/auth.cookies.js';
import type { AuthRepository } from '../auth/auth.repository.js';
import { createAuthService } from '../auth/auth.service.js';
import { parse } from '../../errors/validation.js';
import type { ImageKitProvider } from './imagekit.provider.js';
import type { MediaConfig } from './media.config.js';
import { mediaSort, type MediaRepository } from './media.repository.js';
import { createMediaService, mediaUnavailable } from './media.service.js';

const positive = z
  .string()
  .regex(/^[1-9][0-9]*$/)
  .transform(Number);
const listQuery = z.strictObject({
  page: positive.pipe(z.int().max(10_000_000)).default(1),
  pageSize: positive.pipe(z.int().max(100)).default(20),
  search: z
    .string()
    .trim()
    .max(180)
    .refine((value) => !value.includes('\0'))
    .optional(),
  usage: z.enum(['used', 'unused']).optional(),
  sortBy: z.enum(mediaSort).default('createdAt'),
  sortDirection: z.enum(['asc', 'desc']).default('desc'),
});
const metadata = z.strictObject({
  defaultAltText: z
    .string()
    .trim()
    .max(500)
    .refine((value) => !value.includes('\0'))
    .nullable()
    .transform((value) => value || null),
});

export function createMediaRouter(
  auth: AuthConfig,
  authRepository: AuthRepository,
  options: {
    repository: MediaRepository;
    config: MediaConfig;
    provider?: ImageKitProvider;
  },
) {
  const { repository, config, provider } = options;
  const router = Router();
  const service = createMediaService(repository, provider);
  const owner = requireAdminRole('OWNER');
  let activeUploads = 0;
  const receive = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.maxFileBytes,
      files: 1,
      fields: 0,
      parts: 2,
      headerPairs: 20,
    },
  }).single('image');
  function readUpload(request: Request, response: Response) {
    return new Promise<void>((resolve, reject) => {
      receive(request, response, (error: unknown) => {
        if (!error) return resolve();
        reject(
          error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE'
            ? new HttpError(413, 'MEDIA_TOO_LARGE', 'The image exceeds the upload size limit.')
            : new HttpError(
                400,
                'MEDIA_INVALID_MULTIPART',
                'Send exactly one image in the image field.',
              ),
        );
      });
    });
  }

  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  router.use(
    adminRequestProtection(auth),
    requireAdmin(createAuthService(auth, authRepository), createCookies(auth).names.access),
  );
  router.get('/', async (request, response) => {
    response.json(await repository.list(parse(listQuery, request.query)));
  });
  router.get('/limits', (_request, response) => {
    response.json({ maxFileBytes: config.maxFileBytes, maxBatchSize: config.maxBatchSize });
  });
  router.get('/:id', async (request, response) => {
    const asset = await repository.get(parse(z.uuid(), request.params.id));
    if (!asset) throw new HttpError(404, 'MEDIA_NOT_FOUND', 'Image not found.');
    response.json(asset);
  });
  router.post('/upload', owner, async (request, response) => {
    if (!request.admin) throw authenticationRequired();
    if (!provider) throw mediaUnavailable();
    if (!request.is('multipart/form-data'))
      throw new HttpError(400, 'MEDIA_INVALID_MULTIPART', 'Use multipart form data.');
    const length = Number(request.get('Content-Length'));
    if (!Number.isSafeInteger(length) || length < 1 || length > config.maxFileBytes + 8192) {
      throw new HttpError(413, 'MEDIA_TOO_LARGE', 'The upload exceeds the request size limit.');
    }
    if (activeUploads >= MEDIA_UPLOAD_CONCURRENCY) {
      response.set('Retry-After', '2');
      throw new HttpError(429, 'MEDIA_UPLOAD_BUSY', 'Uploads are busy. Try again shortly.');
    }
    activeUploads++;
    try {
      await readUpload(request, response);
      if (!request.file) throw new HttpError(400, 'MEDIA_IMAGE_REQUIRED', 'Select an image.');
      const asset = await service.upload(request.file, request.admin.id, config.maxFileBytes);
      response.status(201).location(`${request.baseUrl}/${asset.id}`).json(asset);
    } finally {
      activeUploads--;
    }
  });
  router.post('/external', owner, async (request, response) => {
    if (!request.admin) throw authenticationRequired();
    const input = parse(z.strictObject({
      url: z.string().trim().max(2048).transform(value => externalImageUrl(value)).pipe(z.string()),
      mimeType: z.enum(MEDIA_IMAGE_TYPES),
      defaultAltText: z.string().trim().max(500).nullable(),
      width: z.number().int().positive().max(32767),
      height: z.number().int().positive().max(32767),
    }), request.body);
    const asset = await repository.create({ ...input, imagekitFileId: null }, request.admin.id);
    response.status(201).json(asset);
  });
  router.patch('/:id', owner, async (request, response) => {
    if (!request.admin) throw authenticationRequired();
    const id = parse(z.uuid(), request.params.id);
    const { defaultAltText } = parse(metadata, request.body);
    try {
      response.json(await repository.update(id, defaultAltText, request.admin.id));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new HttpError(404, 'MEDIA_NOT_FOUND', 'Image not found.');
      }
      throw error;
    }
  });
  router.delete('/:id', owner, async (request, response) => {
    if (!request.admin) throw authenticationRequired();
    const { detach } = parse(z.strictObject({ detach: z.literal('true').optional() }), request.query);
    await service.remove(parse(z.uuid(), request.params.id), request.admin.id, detach === 'true');
    response.status(204).end();
  });
  return router;
}
