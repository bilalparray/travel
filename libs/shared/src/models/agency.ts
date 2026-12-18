import type { BookingSource, BookingStatus, BookingType, InquiryStatus } from '../enums/domain.js';

export interface InquiryRequest {
  name: string;
  phone?: string;
  email?: string;
  subject?: string;
  message: string;
}
export interface RecordPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface InquirySummary {
  id: string;
  kind: 'GENERAL' | 'CUSTOM_TRIP';
  status: InquiryStatus;
  source: BookingSource;
  subject: string | null;
  contactName: string | null;
  createdAt: string;
}
export interface InquiryDetail extends InquirySummary {
  customerId: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  message: string | null;
  internalAdminNotes: string | null;
  anonymizedAt: string | null;
  closedAt: string | null;
  updatedAt: string;
}
export interface CustomerProfile {
  id: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  archivedAt: string | null;
  anonymizedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface CustomerBooking {
  id: string;
  reference: string;
  status: BookingStatus;
  type: BookingType;
  createdAt: string;
}
export interface AgencyEditableFields {
  description?: string | null;
  about?: string | null;
  privacyPolicy?: string | null;
  termsAndConditions?: string | null;
  businessHours?: string | null;
  footerHeading?: string | null;
  footerMessage?: string | null;
  contactMessage?: string | null;
  footerMediaId?: string | null;
  planningMediaId?: string | null;
  name: string | null;
  fullName: string | null;
  tagline: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  websiteUrl: string | null;
  facebookUrl: string | null;
  instagramUrl: string | null;
  youtubeUrl: string | null;
  logoMediaId: string | null;
}
export interface AgencySettings extends AgencyEditableFields {
  footerMedia?: { url: string } | null;
  planningMedia?: { url: string } | null;
  id: string;
  updatedAt: string;
  logoUrl: string | null;
  logoMedia: { url: string } | null;
  defaultCurrency: string;
  defaultTimezone: string;
}
