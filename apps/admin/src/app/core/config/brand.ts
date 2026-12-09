import { InjectionToken } from '@angular/core';
import { BRAND_CONFIG } from '@tuktuk/shared';

export const BRAND = new InjectionToken<typeof BRAND_CONFIG>('Agency branding', {
  providedIn: 'root',
  factory: () => BRAND_CONFIG,
});
