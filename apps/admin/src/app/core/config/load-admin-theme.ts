import { inject } from '@angular/core';
import type { ResolveFn } from '@angular/router';
import { PrimeNG } from 'primeng/config';

export const loadAdminTheme: ResolveFn<boolean> = async () => {
  const prime = inject(PrimeNG);
  if (!prime.theme()?.preset) {
    const { adminPreset } = await import('./admin-preset');
    prime.setThemeConfig({
      theme: {
        preset: adminPreset,
        options: {
          darkModeSelector: '.admin-dark',
          cssLayer: { name: 'primeng', order: 'theme, base, primeng, components, utilities' },
        },
      },
    });
  }
  return true;
};
