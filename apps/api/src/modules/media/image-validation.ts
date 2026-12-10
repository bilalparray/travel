import sharp from 'sharp';
import { HttpError } from '../../errors/http-error.js';

const maxEdge = 8192;
const maxPixels = 16_000_000;
const formats = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
type Format = keyof typeof formats;

function signature(buffer: Buffer): Format | undefined {
  if (buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP')
    return 'webp';
  return undefined;
}

export async function decodeImage(buffer: Buffer, maximumBytes: number) {
  const format = signature(buffer);
  if (!format) throw new HttpError(415, 'MEDIA_UNSUPPORTED', 'Select a JPEG, PNG or WebP image.');
  try {
    const image = sharp(buffer, { failOn: 'warning', limitInputPixels: maxPixels });
    const metadata = await image.metadata();
    if (
      metadata.format !== format ||
      !metadata.width ||
      !metadata.height ||
      metadata.width > maxEdge ||
      metadata.height > maxEdge ||
      (metadata.pages ?? 1) > 1
    ) {
      throw new Error('Invalid image properties');
    }
    // Re-encoding verifies the complete image and strips metadata, including EXIF location.
    const { data, info } = await image
      .rotate()
      .toFormat(format)
      .toBuffer({ resolveWithObject: true });
    if (data.length > maximumBytes) {
      throw new HttpError(
        413,
        'MEDIA_TOO_LARGE',
        'The decoded image exceeds the upload size limit.',
      );
    }
    return {
      bytes: data,
      width: info.width,
      height: info.height,
      mimeType: formats[format],
      format,
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(
      400,
      'MEDIA_INVALID_IMAGE',
      'The image is damaged, animated or exceeds the supported dimensions.',
    );
  }
}
