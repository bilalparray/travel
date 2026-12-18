import { z } from 'zod';
import { contactName, customerPhone, optionalEmail, phone } from '../bookings/booking.validation.js';

const optionalPhone = z.preprocess(
  (value) => typeof value === 'string' && !value.trim() ? undefined : value,
  phone.optional(),
);
const optionalBusinessPhone = z.preprocess(
  value => typeof value === 'string' && !value.trim() ? undefined : value,
  customerPhone.optional(),
);
const contact = { name: contactName, phone: optionalPhone, email: optionalEmail };
const hasChannel = (value: { phone?: string; email?: string }) => Boolean(value.phone || value.email);
const inquiryFields = {
  ...contact,
  subject: z.string().trim().max(200).optional(),
  message: z.string().trim().min(1).max(4000),
};
export const inquiryInput = z.strictObject({
  ...inquiryFields,
  phone: z.preprocess(value => typeof value === 'string' && !value.trim() ? undefined : value, customerPhone.optional()),
}).refine(hasChannel, 'Provide a phone number or email.');
export const assistedInquiry = z.strictObject({
  ...inquiryFields,
  source: z.enum(['ADMIN', 'PHONE', 'WHATSAPP', 'WALK_IN']),
  existingCustomerId: z.uuid().optional(),
}).refine(hasChannel, 'Provide a phone number or email.');
export const timestamp = z.iso.datetime({ precision: 3 });
export const inquiryStatus = z.enum(['NEW', 'CONTACTED', 'CLOSED']);
export const inquiryUpdate = z.strictObject({
  updatedAt: timestamp,
  status: inquiryStatus.optional(),
  internalAdminNotes: z.string().trim().max(4000).optional(),
}).refine((value) => value.status !== undefined || value.internalAdminNotes !== undefined);
export const customerUpdate = z.strictObject({ ...contact, updatedAt: timestamp })
  .refine(hasChannel, 'Provide a phone number or email.');

const pagination = {
  page: z.string().regex(/^\d{1,4}$/).transform(Number).pipe(z.number().min(1)).optional().default(1),
  pageSize: z.string().regex(/^\d{1,2}$/).transform(Number).pipe(z.number().min(1).max(50)).optional().default(20),
};
const filters = {
  ...pagination,
  search: z.string().trim().max(180).optional(),
  direction: z.enum(['asc', 'desc']).default('desc'),
};
export const inquiryFilters = z.strictObject({
  ...filters, status: inquiryStatus.optional(), from: z.iso.date().optional(), to: z.iso.date().optional(),
  sort: z.enum(['createdAt', 'status', 'contactName']).default('createdAt'),
}).refine((value) => !value.from || !value.to || value.from <= value.to);
export const customerFilters = z.strictObject({
  ...filters, sort: z.enum(['createdAt', 'fullName', 'email', 'phone']).default('createdAt'),
});
export const historyFilters = z.strictObject(pagination);

const nullableText = (limit: number) => z.string().trim().max(limit).nullable()
  .transform((value) => value || null).optional();
const link = z.string().trim().max(2048).pipe(z.url({ protocol: /^https$/ }))
  .refine((value) => { const url = new URL(value); return !url.username && !url.password; });
const nullableLink = z.union([link, z.literal(''), z.null()]).transform((value) => value || null).optional();
export const settingsUpdate = z.strictObject({
  updatedAt: timestamp,
  name: nullableText(120), fullName: nullableText(200), tagline: nullableText(250),
  description: nullableText(2000), about: nullableText(12000),
  privacyPolicy: nullableText(30000), termsAndConditions: nullableText(30000),
  businessHours: nullableText(500), footerHeading: nullableText(160), footerMessage: nullableText(500),
  contactMessage: nullableText(1000), footerMediaId: z.uuid().nullable().optional(),
  planningMediaId: z.uuid().nullable().optional(),
  address: nullableText(2000), logoMediaId: z.uuid().nullable().optional(),
  email: z.union([z.null(), optionalEmail]).transform((value) => value ?? null).optional(),
  phone: z.union([z.null(), optionalBusinessPhone]).transform((value) => value ?? null).optional(),
  whatsapp: z.union([z.null(), optionalBusinessPhone]).transform((value) => value ?? null).optional(),
  websiteUrl: nullableLink, facebookUrl: nullableLink, instagramUrl: nullableLink, youtubeUrl: nullableLink,
}).refine((value) => Object.entries(value).some(([key, field]) => key !== 'updatedAt' && field !== undefined));
