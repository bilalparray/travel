import type {
  PublicCard,
  PublicCatalogue,
  PublicDetails,
  PublicHome,
  PublicListQuery,
  PublicPage,
  Money,
} from '@tuktuk/shared';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { homepageCtaPath } from '@tuktuk/shared';
import { publicHomepage, visibleHomepageSections } from '../homepage/homepage.public.js';
import {
  categoryFields,
  cover,
  coverFields,
  gallery,
  galleryFields,
  linkFields,
  mapsUrl,
  money,
  publicSettings,
  settingsFields,
  youtubeId,
} from './public.dto.js';

const published = 'PUBLISHED';
const destinationVisible = { status: published } as const;
export const packageVisible = {
  status: published,
  destinations: { some: {}, every: { destination: destinationVisible } },
  itinerary: { none: { destination: { is: { status: { not: published } } } } },
} as const satisfies Prisma.TourPackageWhereInput;
export const hotelVisible = { status: published, destination: destinationVisible } as const;
export const carVisible = { status: published, vehicleCategory: { status: published } } as const;

export async function catalogueCtaAvailable(db: Prisma.TransactionClient, path: string) {
  if (!homepageCtaPath(path)) return false;
  const [, kind, slug] = path.split('/');
  if (!slug) return true;
  const select = { id: true } as const;
  switch (kind) {
    case 'destinations': return Boolean(await db.destination.findFirst({ where: { ...destinationVisible, slug }, select }));
    case 'packages': return Boolean(await db.tourPackage.findFirst({ where: { ...packageVisible, slug }, select }));
    case 'hotels': return Boolean(await db.hotel.findFirst({ where: { ...hotelVisible, slug }, select }));
    case 'cars': return Boolean(await db.car.findFirst({ where: { ...carVisible, slug }, select }));
    default: return false;
  }
}
const basic = { name: true, slug: true, description: true, gallery: coverFields } as const;
const seo = {
  seoTitle: true,
  seoDescription: true,
  youtubeUrl: true,
  gallery: galleryFields,
} as const;
const destinationFields = { ...basic, countryCode: true, region: true } as const;
const packageFields = {
  ...basic,
  summary: true,
  category: true,
  durationNights: true,
  startingPrice: true,
  discountedPrice: true,
  currencyCode: true,
  pricingType: true,
  destinations: { orderBy: { position: 'asc' }, select: { destination: { select: linkFields } } },
} as const satisfies Prisma.TourPackageSelect;
const hotelFields = {
  ...basic,
  id: true,
  category: true,
  starRating: true,
  destination: { select: linkFields },
} as const;
const carFields = {
  ...basic,
  seats: true,
  luggageCapacity: true,
  pricingType: true,
  startingPrice: true,
  currencyCode: true,
  vehicleCategory: { select: categoryFields },
} as const;
type Destination = Prisma.DestinationGetPayload<{ select: typeof destinationFields }>;
type Package = Prisma.TourPackageGetPayload<{ select: typeof packageFields }>;
type Hotel = Prisma.HotelGetPayload<{ select: typeof hotelFields }>;
type Car = Prisma.CarGetPayload<{ select: typeof carFields }>;

function common(row: Destination | Package | Hotel | Car) {
  return {
    name: row.name,
    slug: row.slug,
    description: excerpt(row.description),
    cover: cover(row.gallery, row.name),
  };
}
function excerpt(value: string | null) {
  if (!value || value.length <= 240) return value;
  return value.slice(0, 239).trimEnd() + '…';
}
function destination(row: Destination) {
  return {
    ...common(row),
    kind: 'destinations' as const,
    countryCode: row.countryCode,
    region: row.region,
  };
}
function tour(row: Package) {
  return {
    ...common(row),
    kind: 'packages' as const,
    description: excerpt(row.summary ?? row.description),
    category: row.category,
    durationNights: row.durationNights,
    destinations: row.destinations.map((link) => link.destination),
    pricingType: row.pricingType,
    price: money(row.startingPrice, row.currencyCode),
    discountedPrice: money(row.discountedPrice, row.currencyCode),
  };
}
function hotel(row: Hotel, prices: Map<string, Money[]>) {
  return {
    ...common(row),
    kind: 'hotels' as const,
    category: row.category,
    starRating: row.starRating,
    destination: row.destination,
    prices: prices.get(row.id) ?? [],
  };
}
function car(row: Car) {
  return {
    ...common(row),
    kind: 'cars' as const,
    category: row.vehicleCategory,
    seats: row.seats,
    luggageCapacity: row.luggageCapacity,
    pricingType: row.pricingType,
    price: money(row.startingPrice, row.currencyCode),
  };
}

async function hotelCards(db: Prisma.TransactionClient, rows: Hotel[]) {
  const prices = new Map<string, Money[]>();
  if (!rows.length) return [];
  const groups = await db.hotelRoomCategory.groupBy({
    by: ['hotelId', 'currencyCode'],
    where: {
      hotelId: { in: rows.map(({ id }) => id) },
      status: published,
      hotel: hotelVisible,
      nightlyPrice: { not: null },
      currencyCode: { not: null },
    },
    _min: { nightlyPrice: true },
    orderBy: { currencyCode: 'asc' },
  });
  for (const group of groups) {
    const price = money(group._min.nightlyPrice, group.currencyCode);
    if (!price) continue;
    const rates = prices.get(group.hotelId) ?? [];
    rates.push(price);
    prices.set(group.hotelId, rates);
  }
  return rows.map((row) => hotel(row, prices));
}

const nameOrder = [{ name: 'asc' }, { slug: 'asc' }] as const;
const newest = [{ publishedAt: 'desc' }, { slug: 'asc' }] as const;
const featured = [{ isFeatured: 'desc' }, ...newest] as const;
function order(sort: PublicListQuery['sort'], hasFeatured: boolean) {
  if (sort === 'name') return [...nameOrder];
  return sort === 'featured' && hasFeatured ? [...featured] : [...newest];
}
function matching(search?: string) {
  return { contains: search?.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
}
function metadata(row: {
  name: string;
  gallery: Parameters<typeof gallery>[0];
  seoTitle: string | null;
  seoDescription: string | null;
  youtubeUrl: string | null;
}) {
  return {
    gallery: gallery(row.gallery, row.name),
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    youtubeId: youtubeId(row.youtubeUrl),
  };
}

export function createPublicRepository(prisma: PrismaClient) {
  function read<T>(work: (db: Prisma.TransactionClient) => Promise<T>) {
    return prisma.$transaction(
      async (db) => {
        await db.$executeRaw`SET LOCAL statement_timeout = '3000ms'`;
        return work(db);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        maxWait: 2000,
        timeout: 5000,
      },
    );
  }
  return {
    settings: () =>
      read(async (db) => {
        const brand = await db.agencySettings.findUnique({ where: { singleton: true }, select: settingsFields });
        const destinations = await db.destination.findMany({
          where: destinationVisible, select: linkFields, orderBy: [...newest], take: 4,
        });
        const homepage = await db.homepageSettings.findUnique({ where: { singleton: true }, select: { sections: true } });
        const hasFaqs = visibleHomepageSections(homepage?.sections).some(section => section.type === 'faqs')
          && Boolean(await db.homepageFaq.findFirst({ where: { status: published }, select: { id: true } }));
        return { ...publicSettings(brand), footer: { destinations, hasFaqs } };
      }),
    home: () =>
      read(async (db): Promise<PublicHome> => {
        const destinations = await db.destination.findMany({
          where: destinationVisible,
          select: destinationFields,
          orderBy: [...newest],
          take: 4,
        });
        const packages = await db.tourPackage.findMany({
          where: packageVisible,
          select: packageFields,
          orderBy: [...featured],
          take: 4,
        });
        const hotels = await db.hotel.findMany({
          where: hotelVisible,
          select: hotelFields,
          orderBy: [...featured],
          take: 4,
        });
        const cars = await db.car.findMany({
          where: carVisible,
          select: carFields,
          orderBy: [...featured],
          take: 4,
        });
        const reviews = await db.agencyReview.findMany({
          where: { status: 'APPROVED' },
          select: { id: true, displayName: true, rating: true, comment: true, createdAt: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 3,
        });
        return {
          destinations: destinations.map(destination),
          packages: packages.map(tour),
          hotels: await hotelCards(db, hotels),
          cars: cars.map(car),
          reviews: reviews.map(review => ({ ...review, createdAt: review.createdAt.toISOString() })),
          content: await publicHomepage(db, path => catalogueCtaAvailable(db, path)),
        };
      }),
    list: (kind: PublicCatalogue, query: PublicListQuery) =>
      read(async (db): Promise<PublicPage> => {
        const {
          search,
          destination: destinationSlug,
          page,
          pageSize,
          maxNights,
          minSeats,
          sort,
          category,
        } = query;
        const paging = { skip: (page - 1) * pageSize, take: pageSize };
        const filter = matching(search);
        const commonSearch = search
          ? [{ name: filter }, { description: filter }, { slug: filter }]
          : undefined;
        const result = (items: PublicCard[], total: number) => ({
          items,
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        });
        if (kind === 'destinations') {
          const where = {
            ...destinationVisible,
            OR: commonSearch && [...commonSearch, { region: filter }, { countryCode: filter }],
          };
          const records = await db.destination.findMany({
            ...paging,
            where,
            select: destinationFields,
            orderBy: order(sort, false) as Prisma.DestinationOrderByWithRelationInput[],
          });
          return result(records.map(destination), await db.destination.count({ where }));
        }
        if (kind === 'packages') {
          const where: Prisma.TourPackageWhereInput = {
            ...packageVisible,
            category: category as Prisma.TourPackageWhereInput['category'],
            durationNights: maxNights === undefined ? undefined : { lte: maxNights },
            AND: destinationSlug
              ? { destinations: { some: { destination: { slug: destinationSlug } } } }
              : undefined,
            OR: commonSearch && [
              ...commonSearch,
              { summary: filter },
              { destinations: { some: { destination: { name: filter } } } },
            ],
          };
          const records = await db.tourPackage.findMany({
            ...paging,
            where,
            select: packageFields,
            orderBy: order(sort, true),
          });
          return {
            ...result(records.map(tour), await db.tourPackage.count({ where })),
            destinations: await destinationOptions(db, destinationSlug),
          };
        }
        if (kind === 'hotels') {
          const where: Prisma.HotelWhereInput = {
            ...hotelVisible,
            destination: { ...destinationVisible, slug: destinationSlug },
            category: category as Prisma.HotelWhereInput['category'],
            OR: commonSearch && [
              ...commonSearch,
              { address: filter },
              { destination: { name: filter } },
            ],
          };
          const records = await db.hotel.findMany({
            ...paging,
            where,
            select: hotelFields,
            orderBy: order(sort, true),
          });
          return {
            ...result(await hotelCards(db, records), await db.hotel.count({ where })),
            destinations: await destinationOptions(db, destinationSlug),
          };
        }
        const where: Prisma.CarWhereInput = {
          ...carVisible,
          vehicleCategory: {
            ...carVisible.vehicleCategory,
            code: category as Prisma.VehicleCategoryRecordWhereInput['code'],
          },
          seats: minSeats === undefined ? undefined : { gte: minSeats },
          OR: commonSearch && [
            ...commonSearch,
            { model: filter },
            { manufacturer: filter },
            { vehicleCategory: { name: filter } },
          ],
        };
        const records = await db.car.findMany({
          ...paging,
          where,
          select: carFields,
          orderBy: order(sort, true),
        });
        return {
          ...result(records.map(car), await db.car.count({ where })),
          categories: await db.vehicleCategoryRecord.findMany({
            where: { status: published },
            select: categoryFields,
            orderBy: [{ name: 'asc' }, { slug: 'asc' }],
          }),
        };
      }),
    details: (kind: PublicCatalogue, slug: string) =>
      read(async (db): Promise<PublicDetails | null> => {
        if (kind === 'destinations') {
          const row = await db.destination.findFirst({
            where: { ...destinationVisible, slug },
            select: { ...destinationFields, gallery: galleryFields },
          });
          if (!row) return null;
          const packages = await db.tourPackage.findMany({
            where: {
              ...packageVisible,
              AND: { destinations: { some: { destination: { slug } } } },
            },
            select: packageFields,
            orderBy: [...featured],
            take: 6,
          });
          const hotels = await db.hotel.findMany({
            where: { ...hotelVisible, destination: { ...destinationVisible, slug } },
            select: hotelFields,
            orderBy: [...featured],
            take: 6,
          });
          return {
            ...destination(row),
            description: row.description,
            gallery: gallery(row.gallery, row.name),
            seoTitle: null,
            seoDescription: null,
            youtubeId: null,
            packages: packages.map(tour),
            hotels: await hotelCards(db, hotels),
          };
        }
        if (kind === 'packages') {
          const row = await db.tourPackage.findFirst({
            where: { ...packageVisible, slug },
            select: {
              ...packageFields,
              ...seo,
              minTravellers: true,
              maxTravellers: true,
              accommodationDetails: true,
              transportationDetails: true,
              mealDetails: true,
              importantInformation: true,
              cancellationPolicy: true,
              itinerary: {
                orderBy: { dayNumber: 'asc' },
                select: {
                  dayNumber: true,
                  title: true,
                  description: true,
                  destination: { select: linkFields },
                },
              },
              terms: {
                orderBy: [{ position: 'asc' }, { id: 'asc' }],
                select: { kind: true, description: true },
              },
            },
          });
          if (!row) return null;
          const related = await db.tourPackage.findMany({
            where: {
              ...packageVisible,
              slug: { not: slug },
              AND: {
                destinations: {
                  some: {
                    destination: {
                      slug: { in: row.destinations.map((item) => item.destination.slug) },
                    },
                  },
                },
              },
            },
            select: packageFields,
            orderBy: [...featured],
            take: 4,
          });
          return {
            ...tour(row),
            ...metadata(row),
            overview: row.description,
            minTravellers: row.minTravellers,
            maxTravellers: row.maxTravellers,
            itinerary: row.itinerary,
            inclusions: row.terms
              .filter(({ kind }) => kind === 'INCLUSION')
              .map(({ description }) => description),
            exclusions: row.terms
              .filter(({ kind }) => kind === 'EXCLUSION')
              .map(({ description }) => description),
            accommodationDetails: row.accommodationDetails,
            transportationDetails: row.transportationDetails,
            mealDetails: row.mealDetails,
            importantInformation: row.importantInformation,
            cancellationPolicy: row.cancellationPolicy,
            related: related.map(tour),
          };
        }
        if (kind === 'hotels') {
          const row = await db.hotel.findFirst({
            where: { ...hotelVisible, slug },
            select: {
              ...hotelFields,
              ...seo,
              address: true,
              checkInTime: true,
              checkOutTime: true,
              googleMapsUrl: true,
              cancellationPolicy: true,
              mealPlans: true,
              amenities: {
                orderBy: [{ amenity: { name: 'asc' } }, { amenityId: 'asc' }],
                select: { amenity: { select: { name: true } } },
              },
              rooms: {
                where: { status: published },
                orderBy: [...nameOrder],
                select: {
                  slug: true,
                  name: true,
                  description: true,
                  maxGuests: true,
                  nightlyPrice: true,
                  currencyCode: true,
                  gallery: galleryFields,
                },
              },
            },
          });
          if (!row) return null;
          const [card = hotel(row, new Map())] = await hotelCards(db, [row]);
          return {
            ...card,
            description: row.description,
            ...metadata(row),
            address: row.address,
            checkInTime: row.checkInTime?.toISOString().slice(11, 19) ?? null,
            checkOutTime: row.checkOutTime?.toISOString().slice(11, 19) ?? null,
            mapsUrl: mapsUrl(row.googleMapsUrl),
            cancellationPolicy: row.cancellationPolicy,
            amenities: row.amenities.map(({ amenity }) => amenity.name),
            mealPlans: row.mealPlans,
            rooms: row.rooms.map(
              ({
                slug,
                name,
                description,
                maxGuests,
                nightlyPrice,
                currencyCode,
                gallery: images,
              }) => ({
                slug,
                name,
                description,
                maxGuests,
                price: money(nightlyPrice, currencyCode),
                gallery: gallery(images, name),
              }),
            ),
          };
        }
        const row = await db.car.findFirst({
          where: { ...carVisible, slug },
          select: {
            ...carFields,
            ...seo,
            manufacturer: true,
            model: true,
            transmission: true,
            hasAc: true,
            driverIncluded: true,
            includedCharges: true,
            excludedCharges: true,
            termsAndConditions: true,
          },
        });
        if (!row) return null;
        return {
          ...car(row),
          description: row.description,
          ...metadata(row),
          manufacturer: row.manufacturer,
          model: row.model,
          transmission: row.transmission,
          hasAc: row.hasAc,
          driverIncluded: row.driverIncluded,
          includedCharges: row.includedCharges,
          excludedCharges: row.excludedCharges,
          termsAndConditions: row.termsAndConditions,
        };
      }),
    sitemap: (kind: PublicCatalogue, after?: string) =>
      read(async (db) => {
        const query = { select: { slug: true }, orderBy: { slug: 'asc' as const }, take: 1001 };
        const slug = after ? { gt: after } : undefined;
        const rows =
          kind === 'destinations'
            ? await db.destination.findMany({ ...query, where: { ...destinationVisible, slug } })
            : kind === 'packages'
              ? await db.tourPackage.findMany({ ...query, where: { ...packageVisible, slug } })
              : kind === 'hotels'
                ? await db.hotel.findMany({ ...query, where: { ...hotelVisible, slug } })
                : await db.car.findMany({ ...query, where: { ...carVisible, slug } });
        return {
          paths: rows.slice(0, 1000).map((row) => '/' + kind + '/' + row.slug),
          ...(rows.length > 1000 && { next: rows[999]?.slug }),
        };
      }),
  };
}

async function destinationOptions(db: Prisma.TransactionClient, selected?: string) {
  const items = await db.destination.findMany({
    where: destinationVisible,
    select: linkFields,
    orderBy: [...nameOrder],
    take: 100,
  });
  if (!selected || items.some(({ slug }) => slug === selected)) return items;
  const item = await db.destination.findFirst({
    where: { ...destinationVisible, slug: selected },
    select: linkFields,
  });
  return item ? [item, ...items] : items;
}

export type PublicRepository = ReturnType<typeof createPublicRepository>;
