import { inject } from '@angular/core';
import type { ActivatedRouteSnapshot, ResolveFn } from '@angular/router';
import {
  HotelCategory,
  PackageCategory,
  VehicleCategory,
  type Money,
  type PublicCard,
  type PublicCatalogue,
} from '@tuktuk/shared';
import { forkJoin, map } from 'rxjs';
import { PublicApi } from './public-api';
import { SiteSeo } from './seo';

export const catalogueLabels = {
  destinations: 'Destinations',
  packages: 'Tour Packages',
  hotels: 'Hotels',
  cars: 'Car Rentals',
};
export const catalogueDescriptions = {
  destinations: 'Find a destination for your next trip.',
  packages: 'Explore itineraries, inclusions and starting rates.',
  hotels: 'Explore stays, amenities and room categories.',
  cars: 'Compare vehicles, passenger capacity and rental rates.',
};
export const information = {
  about: 'About Us',
  contact: 'Contact',
  'privacy-policy': 'Privacy Policy',
  'terms-and-conditions': 'Terms and Conditions',
} as const;
export type InformationKey = keyof typeof information;
export const selection = [
  { kind: 'destinations', short: 'Explore places', icon: '⌖' },
  { kind: 'packages', short: 'Find a tour', icon: '↗' },
  { kind: 'hotels', short: 'Find a stay', icon: '⌂' },
  { kind: 'cars', short: 'Find a ride', icon: '◇' },
] as const;

export function label(value: string) {
  return value
    .toLowerCase()
    .replace(
      /(^|_)([a-z])/g,
      (_, space, first: string) => (space ? ' ' : '') + first.toUpperCase(),
    );
}

export function amount(value: Money) {
  return value.currencyCode + ' ' + value.amount;
}

export function nightsLabel(nights: number) {
  return nights === 0 ? 'Day trip' : nights === 1 ? '1 night' : nights + ' nights';
}

export function cardPrice(card: PublicCard): string | null {
  switch (card.kind) {
    case 'destinations':
      return null;
    case 'hotels':
      return card.prices.length
        ? card.prices.map((price) => 'From ' + amount(price) + ' per night').join(' · ')
        : 'Price on request';
    case 'packages': {
      const value = card.discountedPrice ?? card.price;
      return value
        ? 'From ' +
            amount(value) +
            (card.pricingType === 'PER_PERSON' ? ' per person' : ' per group')
        : 'Price on request';
    }
    case 'cars': {
      const basis = {
        PER_DAY: ' per day',
        PER_KILOMETRE: ' per kilometre',
        FIXED_TRIP: ' per trip',
        ON_REQUEST: '',
      };
      return card.price
        ? 'From ' + amount(card.price) + basis[card.pricingType]
        : 'Price on request';
    }
  }
}

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function listParams(
  route: ActivatedRouteSnapshot,
  kind: PublicCatalogue,
): Record<string, string> {
  const value = route.queryParamMap;
  const params: Record<string, string> = {};
  const search = value.get('search')?.trim().replaceAll('\0', '').slice(0, 120);
  if (search) params['search'] = search;
  const sort = value.get('sort');
  if (sort === 'name' || sort === 'newest') params['sort'] = sort;
  const page = value.get('page') ?? '';
  if (/^[1-9]\d{0,4}$/.test(page) && Number(page) <= 10000) params['page'] = page;
  const destination = value.get('destination') ?? '';
  if (
    (kind === 'packages' || kind === 'hotels') &&
    destination.length <= 160 &&
    slugPattern.test(destination)
  )
    params['destination'] = destination;
  const category = value.get('category') ?? '';
  const choices: readonly string[] =
    kind === 'packages'
      ? Object.values(PackageCategory)
      : kind === 'hotels'
        ? Object.values(HotelCategory)
        : kind === 'cars'
          ? Object.values(VehicleCategory)
          : [];
  if (choices.includes(category)) params['category'] = category;
  const capacityFilter = kind === 'packages' ? 'maxNights' : kind === 'cars' ? 'minSeats' : null;
  if (capacityFilter) {
    const limit = value.get(capacityFilter) ?? '';
    if (
      /^(0|[1-9]\d{0,4})$/.test(limit) &&
      Number(limit) <= 32767 &&
      (kind === 'packages' || Number(limit) > 0)
    )
      params[capacityFilter] = limit;
  }
  return params;
}

export const resolveHome: ResolveFn<unknown> = () => {
  const api = inject(PublicApi);
  const seo = inject(SiteSeo);
  return forkJoin({ home: api.home(), settings: api.settings }).pipe(
    map((data) => {
      seo.apply({
        title: 'Travel, made personal',
        description: data.settings.tagline,
        brand: data.settings.name,
        path: '/',
        favicon: data.settings.faviconUrl,
        image: data.home.data?.destinations[0]?.cover?.url,
        status: data.home.status === 200 ? undefined : 503,
      });
      return data;
    }),
  );
};

export const resolveList: ResolveFn<unknown> = (route) => {
  const api = inject(PublicApi);
  const seo = inject(SiteSeo);
  const kind = route.data['kind'] as PublicCatalogue;
  const params = listParams(route, kind);
  return forkJoin({ result: api.list(kind, params), settings: api.settings }).pipe(
    map(({ result, settings }) => {
      seo.apply({
        title: catalogueLabels[kind],
        description: catalogueDescriptions[kind],
        brand: settings.name,
        path: '/' + kind,
        favicon: settings.faviconUrl,
        status: result.status === 200 ? undefined : 503,
      });
      return { kind, result, params };
    }),
  );
};

export const resolveDetail: ResolveFn<unknown> = (route) => {
  const api = inject(PublicApi);
  const seo = inject(SiteSeo);
  const kind = route.data['kind'] as PublicCatalogue;
  const slug = route.paramMap.get('slug') ?? '';
  return forkJoin({ result: api.details(kind, slug), settings: api.settings }).pipe(
    map((state) => {
      const { result, settings } = state;
      const item = result.data;
      const booking = route.data['booking'] === true;
      seo.apply({
        title:
          (booking && item ? 'Request a booking for ' + item.name : item?.seoTitle) ||
          item?.name ||
          (result.status === 503 ? 'Catalogue unavailable' : 'Page not found'),
        description: item?.seoDescription || item?.description || catalogueDescriptions[kind],
        brand: settings.name,
        path: booking ? '/' + route.url.map((segment) => segment.path).join('/') : '/' + kind + '/' + slug,
        noindex: booking,
        image: item?.cover?.url,
        favicon: settings.faviconUrl,
        status: result.status === 200 ? undefined : result.status === 503 ? 503 : 404,
      });
      return { ...state, kind };
    }),
  );
};

export const resolveInformation: ResolveFn<unknown> = (route) => {
  const api = inject(PublicApi);
  const seo = inject(SiteSeo);
  const key = route.data['key'] as InformationKey;
  return api.settings.pipe(
    map((settings) => {
      seo.apply({
        title: information[key],
        description:
          key === 'about' ? settings.tagline : information[key] + ' for ' + settings.fullName,
        brand: settings.name,
        path: '/' + key,
        favicon: settings.faviconUrl,
        noindex: key === 'privacy-policy' || key === 'terms-and-conditions',
      });
      return { key, settings };
    }),
  );
};

export const resolveNotFound: ResolveFn<unknown> = () => {
  const api = inject(PublicApi);
  const seo = inject(SiteSeo);
  return api.settings.pipe(
    map((settings) =>
      seo.apply({
        title: 'Page not found',
        description: 'This page is unavailable.',
        brand: settings.name,
        path: '/',
        status: 404,
      }),
    ),
  );
};
