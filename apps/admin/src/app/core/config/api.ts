import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken } from '@angular/core';

export const ADMIN_API = new InjectionToken<string>('Admin API base', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    const base = document.querySelector<HTMLMetaElement>('meta[name="tuktuk-admin-api"]')?.content;
    return new URL(base || '/api/v1', document.baseURI).href.replace(/\/$/, '');
  },
});
