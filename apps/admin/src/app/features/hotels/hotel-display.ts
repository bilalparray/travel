import type { Money } from '@tuktuk/shared';

export function hotelLabel(value: string) {
  return value
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/^./, (letter) => letter.toUpperCase());
}
export function nightlyLabel(price: Money | null) {
  return price ? `${price.currencyCode} ${price.amount} per room per night` : 'Price on request';
}
export function hotelPriceLabel(prices: Money[]) {
  return prices.length
    ? prices.map((price) => 'From ' + nightlyLabel(price)).join(' · ')
    : 'Price on request';
}
