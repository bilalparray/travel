import type { GalleryChange, GalleryDetails } from '@tuktuk/shared';
import { HttpError } from '../../errors/http-error.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { assetFields, mediaDetails } from './media.repository.js';

export async function getGallery(
  db: Prisma.TransactionClient,
  id: string,
): Promise<GalleryDetails | null> {
  const row = await db.gallery.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      updatedAt: true,
      items: {
        orderBy: { position: 'asc' },
        select: {
          id: true,
          position: true,
          mediaAssetId: true,
          altTextOverride: true,
          mediaAsset: { select: assetFields },
        },
      },
    },
  });
  return (
    row && {
      ...row,
      updatedAt: row.updatedAt.toISOString(),
      items: row.items.map(({ mediaAsset, ...item }) => ({
        ...item,
        asset: mediaDetails(mediaAsset),
      })),
    }
  );
}

export async function prepareGalleryChange(
  db: Prisma.TransactionClient,
  currentId: string | null,
  name: string,
  input: GalleryChange,
  actorAdminId: string,
) {
  const current = currentId
    ? await db.gallery.findUnique({
        where: { id: currentId },
        select: {
          updatedAt: true,
          _count: {
            select: {
              destinations: true,
              packages: true,
              hotels: true,
              roomCategories: true,
              cars: true,
              homepageSettings: true,
            },
          },
        },
      })
    : null;
  if (
    currentId !== (input.expected?.id ?? null) ||
    (currentId && current?.updatedAt.toISOString() !== input.expected?.updatedAt)
  ) {
    throw new HttpError(409, 'GALLERY_CHANGED', 'The gallery changed. Reload before saving.');
  }
  const shared =
    current && Object.values(current._count).reduce((total, count) => total + count, 0) > 1;
  const audit = (entityId: string, action: string) =>
    db.auditLog.create({
      data: { entityType: 'GALLERY', actorAdminId, entityId, action },
    });
  if (!input.items.length) {
    return {
      galleryId: null,
      afterLink: async () => {
        if (currentId && !shared) {
          await db.gallery.delete({ where: { id: currentId } });
          await audit(currentId, 'DELETE');
        }
      },
    };
  }

  const ids = input.items.map(({ mediaAssetId }) => mediaAssetId);
  if ((await db.mediaAsset.count({ where: { id: { in: ids }, deletionPendingAt: null } })) !== ids.length) {
    throw new HttpError(
      409,
      'GALLERY_MEDIA_UNAVAILABLE',
      'One or more selected images are unavailable.',
    );
  }
  const items = input.items.map((item, position) => ({ ...item, position }));
  if (currentId && current && !shared) {
    // Membership has no downstream foreign keys. Replacing it avoids transient position collisions.
    await db.galleryItem.deleteMany({ where: { galleryId: currentId } });
    await db.gallery.update({
      where: { id: currentId },
      data: {
        updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)),
        items: { createMany: { data: items } },
      },
    });
    await audit(currentId, 'UPDATE');
    return { galleryId: currentId };
  }
  const created = await db.gallery.create({
    data: { name: Array.from(name).slice(0, 150).join(''), items: { createMany: { data: items } } },
    select: { id: true },
  });
  await audit(created.id, 'CREATE');
  return { galleryId: created.id };
}
