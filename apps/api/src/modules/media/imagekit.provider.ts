import { z } from 'zod';
import type { MediaConfig } from './media.config.js';

const providerFile = z.object({
  fileId: z.string().regex(/^[a-zA-Z0-9_-]{1,255}$/),
  filePath: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type ProviderFile = z.infer<typeof providerFile>;

export class ImageKitFailure extends Error {
  constructor(readonly status?: number) {
    super('ImageKit request failed.');
  }
}

export function createImageKitProvider(config: MediaConfig, request = fetch) {
  const { endpoint, privateKey, folder } = config;
  if (!endpoint || !privateKey) return undefined;
  const authorization = 'Basic ' + Buffer.from(privateKey + ':').toString('base64');

  async function send(
    url: string,
    method: string,
    body?: FormData,
    retries = 0,
  ): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await request(url, {
          method,
          body,
          headers: { Authorization: authorization },
          redirect: 'error',
          signal: AbortSignal.timeout(12_000),
        });
        if (response.ok || (method === 'DELETE' && response.status === 404)) return response;
        await response.body?.cancel();
        throw new ImageKitFailure(response.status);
      } catch (error) {
        const status = error instanceof ImageKitFailure ? error.status : undefined;
        if (attempt >= retries || (status !== undefined && status < 500 && status !== 429)) {
          throw new ImageKitFailure(status);
        }
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
  }

  const fileUrl = (id: string) => `https://api.imagekit.io/v1/files/${encodeURIComponent(id)}`;
  return {
    async upload(bytes: Buffer, mimeType: string, filename: string) {
      const body = new FormData();
      body.set('file', new Blob([Uint8Array.from(bytes)], { type: mimeType }), filename);
      body.set('fileName', filename);
      body.set('folder', folder);
      body.set('useUniqueFileName', 'false');
      body.set('overwriteFile', 'false');
      const response = await send('https://upload.imagekit.io/api/v1/files/upload', 'POST', body);
      return providerFile.parse(await response.json());
    },
    async metadata(id: string) {
      return providerFile.parse(
        await (await send(fileUrl(id) + '/details', 'GET', undefined, 1)).json(),
      );
    },
    async remove(id: string) {
      await send(fileUrl(id), 'DELETE', undefined, 1);
    },
    deliveryUrl(path: string, filename: string) {
      if (path !== `${folder}/${filename}`) throw new ImageKitFailure();
      return endpoint + path;
    },
  };
}
export type ImageKitProvider = NonNullable<ReturnType<typeof createImageKitProvider>>;
