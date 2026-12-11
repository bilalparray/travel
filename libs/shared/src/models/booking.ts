import type { BookingSource, BookingStatus, BookingType } from '../enums/domain.js';
import type {
  AdminBookingSummary, BookingRequestDetails, CatalogueSnapshotV1,
  ConfirmedBookingDetailsV1, Money, PublicBookingContact,
} from './domain.js';

export interface PublicBookingRequest {
  contact: PublicBookingContact;
  details: PublicBookingDetails;
  requestNotes?: string;
}

export type PublicBookingDetails =
  | (Omit<Extract<BookingRequestDetails, { type: 'PACKAGE' }>, 'packageId'> & { slug: string })
  | (Omit<Extract<BookingRequestDetails, { type: 'HOTEL' }>, 'hotelId' | 'roomCategoryId'> & {
      slug: string;
      roomSlug?: string;
    })
  | (Omit<Extract<BookingRequestDetails, { type: 'CAR' }>, 'carId'> & { slug: string });

export interface PublicBookingReceipt {
  reference: string;
  type: BookingType;
  status: 'PENDING';
  message: string;
}

export interface AdminBookingCreate extends Omit<PublicBookingRequest, 'contact' | 'details'> {
  details: BookingRequestDetails;
  source: Exclude<BookingSource, 'WEBSITE'>;
  contact: { name: string; phone?: string; email?: string };
  existingCustomerId?: string;
}

export interface BookingVersion {
  updatedAt: string;
}

export interface BookingUpdate extends BookingVersion {
  internalAdminNotes: string | null;
}

export interface BookingStatusUpdate extends BookingVersion {
  toStatus: Exclude<BookingStatus, 'PENDING' | 'CONFIRMED'>;
  reason?: string;
}

export interface ConfirmBookingRequest extends BookingVersion {
  agreed: Money;
  details: ConfirmedBookingDetailsV1;
}

export interface BookingHistoryItem {
  sequence: number;
  fromStatus: BookingStatus | null;
  toStatus: BookingStatus;
  actor: string | null;
  reason: string | null;
  createdAt: string;
}

export interface BookingListItem extends AdminBookingSummary {
  customerName: string | null;
  serviceName: string;
  travelStart: string;
  travelEnd: string | null;
}

export interface BookingDetail extends BookingListItem, BookingVersion {
  contact: { name: string | null; phone: string | null; email: string | null };
  original: CarBookingOriginal | Exclude<BookingRequestDetails, { type: 'CAR' }>;
  catalogue: CatalogueSnapshotV1;
  requestNotes: string | null;
  internalAdminNotes: string | null;
  confirmedDetails: BookingDetailConfirmation | null;
  confirmedBy: string | null;
  history: BookingHistoryItem[];
  anonymizedAt: string | null;
}

type CarBookingOriginal = Omit<Extract<BookingRequestDetails, { type: 'CAR' }>, 'pickupLocation' | 'dropoffLocation'> & {
  pickupLocation: string | null;
  dropoffLocation: string | null;
};
type BookingDetailConfirmation = Exclude<ConfirmedBookingDetailsV1, { type: 'CAR' }> |
  (CarBookingOriginal & { version: 1 });

export interface BookingFilters {
  search?: string;
  type?: BookingType;
  status?: BookingStatus;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
  sort?: 'createdAt' | 'reference' | 'status';
  direction?: 'asc' | 'desc';
}

export interface BookingPage {
  items: BookingListItem[];
  total: number;
  page: number;
  pageSize: number;
}
