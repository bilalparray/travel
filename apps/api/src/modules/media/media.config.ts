import { z } from 'zod';
import { MEDIA_DEFAULT_BATCH_SIZE, MEDIA_DEFAULT_FILE_MB } from '@tuktuk/shared';

const endpoint = z.url({ protocol: /^https$/ }).refine((value) => {
  const url = new URL(value);
  return (
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    (url.hostname === 'ik.imagekit.io'
      ? /^\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname)
      : url.pathname === '/')
  );
});
const folder = z.string().regex(/^\/tuktuk\/(development|production)(\/[a-zA-Z0-9_-]+)*$/);

export function loadMediaConfig(source: NodeJS.ProcessEnv = process.env) {
  const production = source.NODE_ENV === 'production';
  const config = z
    .object({
      IMAGEKIT_PRIVATE_KEY: z.string().trim().min(1).optional(),
      IMAGEKIT_URL_ENDPOINT: endpoint.optional(),
      IMAGEKIT_FOLDER: folder.default(production ? '/tuktuk/production' : '/tuktuk/development'),
      MEDIA_MAX_FILE_SIZE_MB: z.coerce.number().int().min(1).max(5).default(MEDIA_DEFAULT_FILE_MB),
      MEDIA_MAX_BATCH_SIZE: z.coerce
        .number()
        .int()
        .min(1)
        .max(10)
        .default(MEDIA_DEFAULT_BATCH_SIZE),
    })
    .safeParse(Object.fromEntries(Object.entries(source).filter(([, value]) => value?.trim())));
  if (!config.success) throw new Error('Invalid media configuration.');
  const values = config.data;
  const prefix = production ? '/tuktuk/production' : '/tuktuk/development';
  if (values.IMAGEKIT_FOLDER !== prefix && !values.IMAGEKIT_FOLDER.startsWith(prefix + '/')) {
    throw new Error('ImageKit folder must match the deployment environment.');
  }
  if (production && (!values.IMAGEKIT_PRIVATE_KEY || !values.IMAGEKIT_URL_ENDPOINT)) {
    throw new Error('ImageKit credentials and endpoint are required in production.');
  }
  return {
    privateKey: values.IMAGEKIT_PRIVATE_KEY,
    endpoint: values.IMAGEKIT_URL_ENDPOINT?.replace(/\/$/, ''),
    folder: values.IMAGEKIT_FOLDER,
    maxFileBytes: values.MEDIA_MAX_FILE_SIZE_MB * 1024 * 1024,
    maxBatchSize: values.MEDIA_MAX_BATCH_SIZE,
  };
}
export type MediaConfig = ReturnType<typeof loadMediaConfig>;
