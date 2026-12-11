import type {
  BookingSource,
  BookingStatus,
  BookingType,
  CarPricingType,
  CarTransmission,
  CarTripType,
  HotelCategory,
  HotelMealPlan,
  InquiryStatus,
  PackageCategory,
  PricingType,
  PublicationStatus,
  VehicleCategory,
} from '../enums/domain.js';

/** An ISO 8601 UTC timestamp. */
export type UtcTimestamp = string;
/** A YYYY-MM-DD calendar date. */
export type CalendarDate = string;
/** A base-10 decimal string to preserve PostgreSQL precision over JSON. */
export type DecimalAmount = string;
export const CATALOGUE_PRICE_PATTERN = /^\d{1,12}(?:\.\d{1,2})?$/;

export interface Money {
  amount: DecimalAmount;
  currencyCode: string;
}

export interface CatalogueSummary {
  id: string;
  slug: string;
  name: string;
  status: PublicationStatus;
  isFeatured: boolean;
}

export interface PackageSummary extends CatalogueSummary {
  category: PackageCategory;
  pricingType: PricingType;
  startingPrice: Money | null;
  discountedPrice: Money | null;
  durationNights: number;
}

export interface HotelSummary extends CatalogueSummary {
  category: HotelCategory;
  mealPlans: readonly HotelMealPlan[];
}

export interface CarSummary extends CatalogueSummary {
  category: VehicleCategory;
  seats: number;
  manufacturer: string;
  model: string;
  luggageCapacity: number;
  hasAc: boolean;
  transmission: CarTransmission;
  driverIncluded: boolean;
  startingPrice: Money | null;
  pricingType: CarPricingType;
}

export type BookingRequestDetails =
  | {
      type: 'PACKAGE';
      packageId: string;
      departureDate: CalendarDate;
      adultCount: number;
      childCount: number;
    }
  | {
      type: 'HOTEL';
      hotelId: string;
      roomCategoryId?: string;
      checkInDate: CalendarDate;
      checkOutDate: CalendarDate;
      roomCount: number;
      adultCount: number;
      childCount: number;
    }
  | {
      type: 'CAR';
      carId: string;
      tripType: CarTripType;
      pickupAt: UtcTimestamp;
      returnAt?: UtcTimestamp | null;
      travelTimezone: string;
      pickupLocation: string;
      dropoffLocation: string;
      passengerCount: number;
    };

export interface BookingConfirmation {
  reference: string;
  type: BookingType;
  status: BookingStatus;
  createdAt: UtcTimestamp;
  confirmedAt: UtcTimestamp | null;
}

/** Final arrangements for the originally selected listing. Car addresses are private. */
export type ConfirmedBookingDetailsV1 = { version: 1 } & (
  | Exclude<BookingRequestDetails, { type: 'HOTEL' }>
  | (Extract<BookingRequestDetails, { type: 'HOTEL' }> & { roomCategoryName?: string })
);

export interface PublicBookingContact {
  name: string;
  phone: string;
  email?: string;
}

export interface CurrentAdmin {
  id: string;
  displayName: string;
  email: string;
  role: 'OWNER' | 'MANAGER' | 'AGENT';
}

export interface AdminBookingSummary extends BookingConfirmation {
  id: string;
  source: BookingSource;
  estimatedAmount: DecimalAmount | null;
  agreedAmount: DecimalAmount | null;
  currencyCode: string | null;
}

export interface InquiryReceipt {
  id: string;
  status: InquiryStatus;
  createdAt: UtcTimestamp;
}

/** The catalogue values read at submission, independent of later agreed pricing. */
export interface CatalogueSnapshotV1 {
  version: 1;
  name: string;
  slug: string;
  cataloguePrice:
    | (Money & {
        basis: PricingType | Exclude<CarPricingType, 'ON_REQUEST'> | 'PER_NIGHT';
      })
    | null;
  catalogueDiscountedPrice?: DecimalAmount;
  durationNights?: number;
  minTravellers?: number | null;
  maxTravellers?: number | null;
  description?: string | null;
  room?: { name: string; maxGuests: number };
  seats?: number;
}
