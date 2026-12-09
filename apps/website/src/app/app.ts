import { DOCUMENT } from '@angular/common';
import { Component, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { RouterOutlet } from '@angular/router';
import { BRAND } from './core/config/brand';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  host: {
    '[style.--brand-primary]': 'brand.primaryColor',
    '[style.--brand-secondary]': 'brand.secondaryColor',
    class: 'block min-h-screen',
  },
})
export class App {
  protected readonly brand = inject(BRAND);

  constructor() {
    const document = inject(DOCUMENT);
    const meta = inject(Meta);
    meta.updateTag({ name: 'description', content: this.brand.tagline });
    meta.updateTag({ property: 'og:site_name', content: this.brand.fullName });
    meta.updateTag({ property: 'og:description', content: this.brand.tagline });
    const favicon = document.querySelector('link[rel="icon"]');
    favicon?.setAttribute('href', this.brand.faviconUrl);
  }
}
