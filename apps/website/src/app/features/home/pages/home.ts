import { Component, inject } from '@angular/core';
import { BRAND } from '../../../core/config/brand';

@Component({
  template: `
    <h1 class="text-4xl font-semibold tracking-tight">{{ brand.tagline }}</h1>
    <p class="mt-4 text-slate-600">Tour and travel information is coming soon.</p>
  `,
})
export class Home {
  protected readonly brand = inject(BRAND);
}
