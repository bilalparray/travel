export const BookingType = {
  PACKAGE: 'PACKAGE',
  HOTEL: 'HOTEL',
  CAR: 'CAR',
} as const;
export type BookingType = (typeof BookingType)[keyof typeof BookingType];

export const BookingStatus = {
  PENDING: 'PENDING',
  CONTACTED: 'CONTACTED',
  CONFIRMED: 'CONFIRMED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
  COMPLETED: 'COMPLETED',
} as const;
export type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus];

export const BookingSource = {
  WEBSITE: 'WEBSITE',
  WHATSAPP: 'WHATSAPP',
  PHONE: 'PHONE',
  WALK_IN: 'WALK_IN',
  ADMIN: 'ADMIN',
} as const;
export type BookingSource = (typeof BookingSource)[keyof typeof BookingSource];

export const PublicationStatus = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  ARCHIVED: 'ARCHIVED',
} as const;
export type PublicationStatus = (typeof PublicationStatus)[keyof typeof PublicationStatus];

export const CATALOGUE_TRANSITIONS: Record<PublicationStatus, readonly PublicationStatus[]> = {
  DRAFT: [PublicationStatus.PUBLISHED, PublicationStatus.ARCHIVED],
  PUBLISHED: [PublicationStatus.DRAFT, PublicationStatus.ARCHIVED],
  ARCHIVED: [PublicationStatus.PUBLISHED],
};

export const PackageCategory = {
  ADVENTURE: 'ADVENTURE',
  CULTURAL: 'CULTURAL',
  FAMILY: 'FAMILY',
  HONEYMOON: 'HONEYMOON',
  LEISURE: 'LEISURE',
  OTHER: 'OTHER',
} as const;
export type PackageCategory = (typeof PackageCategory)[keyof typeof PackageCategory];

export const PricingType = {
  PER_PERSON: 'PER_PERSON',
  PER_GROUP: 'PER_GROUP',
} as const;
export type PricingType = (typeof PricingType)[keyof typeof PricingType];

export const VehicleCategory = {
  HATCHBACK: 'HATCHBACK',
  SEDAN: 'SEDAN',
  SUV: 'SUV',
  VAN: 'VAN',
  MINIBUS: 'MINIBUS',
  BUS: 'BUS',
  OTHER: 'OTHER',
} as const;
export type VehicleCategory = (typeof VehicleCategory)[keyof typeof VehicleCategory];

export const HotelCategory = {
  HOTEL: 'HOTEL',
  RESORT: 'RESORT',
  HOMESTAY: 'HOMESTAY',
  GUEST_HOUSE: 'GUEST_HOUSE',
  HOSTEL: 'HOSTEL',
  HOUSEBOAT: 'HOUSEBOAT',
  COTTAGE: 'COTTAGE',
  OTHER: 'OTHER',
} as const;
export type HotelCategory = (typeof HotelCategory)[keyof typeof HotelCategory];

export const HotelMealPlan = {
  ROOM_ONLY: 'ROOM_ONLY',
  BREAKFAST: 'BREAKFAST',
  HALF_BOARD: 'HALF_BOARD',
  FULL_BOARD: 'FULL_BOARD',
  ALL_INCLUSIVE: 'ALL_INCLUSIVE',
} as const;
export type HotelMealPlan = (typeof HotelMealPlan)[keyof typeof HotelMealPlan];

export const CarPricingType = {
  PER_DAY: 'PER_DAY',
  PER_KILOMETRE: 'PER_KILOMETRE',
  FIXED_TRIP: 'FIXED_TRIP',
  ON_REQUEST: 'ON_REQUEST',
} as const;
export type CarPricingType = (typeof CarPricingType)[keyof typeof CarPricingType];

export const CarTransmission = {
  MANUAL: 'MANUAL',
  AUTOMATIC: 'AUTOMATIC',
} as const;
export type CarTransmission = (typeof CarTransmission)[keyof typeof CarTransmission];

export const CarTripType = {
  ONE_WAY: 'ONE_WAY',
  ROUND_TRIP: 'ROUND_TRIP',
  LOCAL_SIGHTSEEING: 'LOCAL_SIGHTSEEING',
  MULTI_DAY: 'MULTI_DAY',
} as const;
export type CarTripType = (typeof CarTripType)[keyof typeof CarTripType];

export const InquiryStatus = {
  NEW: 'NEW',
  CONTACTED: 'CONTACTED',
  CLOSED: 'CLOSED',
} as const;
export type InquiryStatus = (typeof InquiryStatus)[keyof typeof InquiryStatus];

export const BOOKING_STATUS_TRANSITIONS = {
  PENDING: [
    BookingStatus.CONTACTED,
    BookingStatus.CONFIRMED,
    BookingStatus.REJECTED,
    BookingStatus.CANCELLED,
  ],
  CONTACTED: [BookingStatus.CONFIRMED, BookingStatus.REJECTED, BookingStatus.CANCELLED],
  CONFIRMED: [BookingStatus.COMPLETED, BookingStatus.CANCELLED],
  REJECTED: [],
  CANCELLED: [],
  COMPLETED: [],
} as const satisfies Record<BookingStatus, readonly BookingStatus[]>;
