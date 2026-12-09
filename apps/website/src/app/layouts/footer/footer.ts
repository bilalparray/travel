import { Component, inject } from '@angular/core';
import { BRAND } from '../../core/config/brand';

@Component({
  selector: 'app-footer',
  template: `
    <footer class="border-t border-t-[var(--brand-secondary)]">
      <div class="mx-auto max-w-5xl px-5 py-6 text-sm">
        <p>{{ brand.fullName }}</p>
        @if (brand.email) {
          <a [href]="'mailto:' + brand.email">{{ brand.email }}</a>
        }
        @if (brand.phone) {
          <a [href]="'tel:' + brand.phone">{{ brand.phone }}</a>
        }
      </div>
    </footer>
  `,
})
export class Footer {
  protected readonly brand = inject(BRAND);
}
