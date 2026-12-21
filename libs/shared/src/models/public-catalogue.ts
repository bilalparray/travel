import type {
  CarPricingType,
  CarTransmission,
  HotelCategory,
  HotelMealPlan,
  PackageCategory,
  PricingType,
  VehicleCategory,
} from '../enums/domain.js';
import type { Money } from './domain.js';

export const PUBLIC_CATALOGUES = ['destinations', 'packages', 'hotels', 'cars'] as const;
export type PublicCatalogue = (typeof PUBLIC_CATALOGUES)[number];

export interface PublicImage {
  url: string;
  width: number;
  height: number;
  alt: string;
}

export interface PublicSettings {
  description?: string | null;
  about?: string | null;
  privacyPolicy?: string | null;
  termsAndConditions?: string | null;
  businessHours?: string | null;
  footerHeading?: string | null;
  footerMessage?: string | null;
  contactMessage?: string | null;
  footerImage?: PublicImage | null;
  planningImage?: PublicImage | null;
  footer?: { destinations: PublicDestinationLink[]; hasFaqs: boolean };
  name: string;
  fullName: string;
  tagline: string;
  logo: PublicImage | null;
  logoUrl: string | null;
  faviconUrl: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  socialLinks: { facebook: string | null; instagram: string | null; youtube: string | null };
  currency: string;
  timezone: string;
}

export interface PublicDestinationLink {
  slug: string;
  name: string;
}
export interface PublicCategory {
  code: VehicleCategory;
  name: string;
}

interface Card {
  slug: string;
  name: string;
  description: string | null;
  cover: PublicImage | null;
}

export interface PublicDestinationCard extends Card {
  kind: 'destinations';
  region: string | null;
  countryCode: string;
}

export interface PublicPackageCard extends Card {
  kind: 'packages';
  category: PackageCategory;
  pricingType: PricingType;
  durationNights: number;
  destinations: PublicDestinationLink[];
  price: Money | null;
  discountedPrice: Money | null;
}

export interface PublicHotelCard extends Card {
  kind: 'hotels';
  category: HotelCategory;
  destination: PublicDestinationLink;
  starRating: number | null;
  prices: Money[];
}

export interface PublicCarCard extends Card {
  kind: 'cars';
  category: PublicCategory;
  seats: number;
  luggageCapacity: number;
  pricingType: CarPricingType;
  price: Money | null;
}

export type PublicCard =
  PublicDestinationCard | PublicPackageCard | PublicHotelCard | PublicCarCard;

interface Detail {
  gallery: PublicImage[];
  seoTitle: string | null;
  seoDescription: string | null;
  youtubeId: string | null;
}

export interface PublicDestinationDetails extends PublicDestinationCard, Detail {
  packages: PublicPackageCard[];
  hotels: PublicHotelCard[];
}

export interface PublicPackageDetails extends PublicPackageCard, Detail {
  overview: string | null;
  minTravellers: number | null;
  maxTravellers: number | null;
  itinerary: {
    dayNumber: number;
    title: string;
    description: string;
    destination: PublicDestinationLink | null;
  }[];
  inclusions: string[];
  exclusions: string[];
  accommodationDetails: string | null;
  transportationDetails: string | null;
  mealDetails: string | null;
  importantInformation: string | null;
  cancellationPolicy: string | null;
  related: PublicPackageCard[];
}

export interface PublicRoom {
  slug: string;
  name: string;
  description: string | null;
  maxGuests: number;
  price: Money | null;
  gallery: PublicImage[];
}

export interface PublicHotelDetails extends PublicHotelCard, Detail {
  address: string | null;
  checkInTime: string | null;
  checkOutTime: string | null;
  mapsUrl: string | null;
  cancellationPolicy: string | null;
  amenities: string[];
  mealPlans: HotelMealPlan[];
  rooms: PublicRoom[];
}

export interface PublicCarDetails extends PublicCarCard, Detail {
  manufacturer: string;
  model: string;
  transmission: CarTransmission;
  hasAc: boolean;
  driverIncluded: boolean;
  includedCharges: string | null;
  excludedCharges: string | null;
  termsAndConditions: string | null;
}

export type PublicDetails =
  PublicDestinationDetails | PublicPackageDetails | PublicHotelDetails | PublicCarDetails;

export interface PublicListQuery {
  search?: string;
  destination?: string;
  category?: PackageCategory | HotelCategory | VehicleCategory;
  maxNights?: number;
  minSeats?: number;
  sort: 'featured' | 'name' | 'newest';
  page: number;
  pageSize: number;
}

export interface PublicPage {
  items: PublicCard[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  destinations?: PublicDestinationLink[];
  categories?: PublicCategory[];
}

export interface PublicHome {
  content?: import('./homepage-content.js').HomepageContent;
  reviews?: import('./review.js').PublicReview[];
  destinations: PublicDestinationCard[];
  packages: PublicPackageCard[];
  hotels: PublicHotelCard[];
  cars: PublicCarCard[];
}

export interface PublicSitemapPage {
  paths: string[];
  next?: string;
}
