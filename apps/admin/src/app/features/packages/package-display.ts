import type { PackagePricing } from '@tuktuk/shared';

export function durationLabel(nights: number) {
  return nights === 0 ? 'Day trip' : `${nights} ${nights === 1 ? 'night' : 'nights'}`;
}

export function priceLabel(price: PackagePricing) {
  const amount = price.discountedPrice ?? price.startingPrice;
  if (amount === null) return 'Price on request';
  const basis = price.pricingType === 'PER_PERSON' ? 'person' : 'group';
  return `From ${price.currencyCode} ${amount} per ${basis}`;
}
