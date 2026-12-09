import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BRAND } from '../../core/config/brand';

@Component({
  selector: 'app-header',
  imports: [RouterLink],
  template: `
    <header class="border-b-2 border-b-[var(--brand-primary)] bg-white">
      <div class="mx-auto flex max-w-5xl items-center px-5 py-4">
        <a routerLink="/" class="inline-flex items-center gap-3 font-semibold">
          <img [src]="brand.logoUrl" alt="" width="36" height="36" />
          {{ brand.name }}
        </a>
      </div>
    </header>
  `,
})
export class Header {
  protected readonly brand = inject(BRAND);
}
