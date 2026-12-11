import type { PublicCatalogue } from '@tuktuk/shared';

export type ContactContext =
  | { kind: PublicCatalogue; name: string }
  | { kind: 'booking'; reference: string };

export function contactMessage(context?: ContactContext) {
  switch (context?.kind) {
    case 'packages': return 'Hello, I am interested in ' + context.name + '. Please share more details.';
    case 'hotels': return 'Hello, I would like to inquire about ' + context.name + '.';
    case 'cars': return 'Hello, I am interested in renting ' + context.name + '.';
    case 'destinations': return 'Hello, I would like to plan a trip to ' + context.name + '.';
    case 'booking':
      if (/^[A-Z0-9-]{8,24}$/.test(context.reference))
        return 'Hello, I would like assistance with my booking ' + context.reference + '.';
  }
  return 'Hello, I would like to plan a trip.';
}

export function internationalNumber(value: string | null | undefined) {
  const number = value?.replace(/[\s().-]/g, '');
  return number && /^\+[1-9]\d{7,14}$/.test(number) ? number : null;
}

export function callLink(value: string | null | undefined) {
  const number = internationalNumber(value);
  return number ? 'tel:' + number : null;
}

export function whatsAppLink(value: string | null | undefined, context?: ContactContext) {
  const number = internationalNumber(value);
  return number ? 'https://wa.me/' + number.slice(1) + '?text=' + encodeURIComponent(contactMessage(context)) : null;
}
