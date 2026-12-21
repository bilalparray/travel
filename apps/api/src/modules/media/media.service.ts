import { randomUUID } from 'node:crypto';
import { HttpError } from '../../errors/http-error.js';
import { decodeImage } from './image-validation.js';
import { ImageKitFailure, type ImageKitProvider } from './imagekit.provider.js';
import { MediaPersistenceRejected, type MediaRepository } from './media.repository.js';

export const mediaUnavailable = () =>
  new HttpError(503, 'MEDIA_NOT_CONFIGURED', 'Image upload is unavailable.');

export function createMediaService(repository: MediaRepository, provider?: ImageKitProvider) {
  return {
    async remove(id: string, actor: string, detach = false) {
      const asset = await repository.beginDelete(id, actor, detach);
      if (!asset) return;
      try {
        if (asset.imagekitFileId === null) {
          await repository.finishDelete(id, actor);
          return;
        }
        if (!provider) throw new Error('Image storage is unavailable.');
        let alreadyAbsent = false;
        try {
          const details = await provider.metadata(asset.imagekitFileId);
          const filename = details.filePath.split('/').at(-1) ?? '';
          if (details.fileId !== asset.imagekitFileId || provider.deliveryUrl(details.filePath, filename) !== asset.url)
            throw new Error('Image storage path does not match this deployment.');
        } catch (error) {
          if (error instanceof ImageKitFailure && error.status === 404) alreadyAbsent = true;
          else throw error;
        }
        if (!alreadyAbsent) await provider.remove(asset.imagekitFileId);
        await repository.finishDelete(id, actor);
      } catch {
        throw new HttpError(502, 'MEDIA_DELETE_PENDING', 'Image deletion is pending. Retry from the image details page.');
      }
    },
    async upload(file: Express.Multer.File, actor: string, maxBytes: number) {
      if (!provider) throw mediaUnavailable();
      const image = await decodeImage(file.buffer, maxBytes);
      const filename = `${randomUUID()}.${image.format}`;
      let uploaded;
      try {
        uploaded = await provider.upload(image.bytes, image.mimeType, filename);
      } catch (error) {
        const status = error instanceof ImageKitFailure ? error.status : undefined;
        const ambiguous = status === undefined || status >= 500 || status === 408;
        console.warn('media.upload.provider_failure', { filename, status, ambiguous });
        throw new HttpError(
          502,
          ambiguous ? 'MEDIA_UPLOAD_UNCERTAIN' : 'MEDIA_UPLOAD_REJECTED',
          ambiguous
            ? 'Upload outcome is uncertain. Check with an administrator before retrying.'
            : 'Image storage rejected the upload.',
        );
      }
      let url: string;
      try {
        url = provider.deliveryUrl(uploaded.filePath, filename);
      } catch {
        console.warn('media.upload.reconciliation_required', { filename, fileId: uploaded.fileId });
        throw new HttpError(
          502,
          'MEDIA_UPLOAD_UNCERTAIN',
          'Image storage returned an unexpected path. Contact an administrator.',
        );
      }
      try {
        if (uploaded.width !== image.width || uploaded.height !== image.height) {
          throw new MediaPersistenceRejected('Provider dimensions do not match the decoded image.');
        }
        return await repository.create(
          {
            imagekitFileId: uploaded.fileId,
            url,
            mimeType: image.mimeType,
            width: image.width,
            height: image.height,
          },
          actor,
        );
      } catch (error) {
        // A lost transaction response can mean that the insert committed.
        // Only compensate after checking that the newly uploaded ID is absent.
        try {
          if (
            !(error instanceof MediaPersistenceRejected) ||
            (await repository.providerFileExists(uploaded.fileId))
          ) {
            throw new Error('Provider asset requires reconciliation.', { cause: error });
          }
          await provider.remove(uploaded.fileId);
        } catch {
          console.warn('media.upload.reconciliation_required', {
            filename,
            fileId: uploaded.fileId,
          });
          throw new HttpError(
            502,
            'MEDIA_UPLOAD_UNCERTAIN',
            'Upload outcome is uncertain. Check with an administrator before retrying.',
          );
        }
        throw new HttpError(500, 'MEDIA_SAVE_FAILED', 'Could not save the image. You can retry.');
      }
    },
  };
}
