import { DOCUMENT } from '@angular/common';
import { Component, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { RouterOutlet } from '@angular/router';
import { BRAND } from './core/config/brand';
import { AdminPreferences } from './core/config/admin-theme';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  host: {
    class: 'block min-h-screen',
  },
})
export class App {
  protected readonly brand = inject(BRAND);

  constructor() {
    const document = inject(DOCUMENT);
    document.documentElement.style.setProperty('--brand-primary', this.brand.primaryColor);
    document.documentElement.style.setProperty('--brand-secondary', this.brand.secondaryColor);
    inject(AdminPreferences);
    const meta = inject(Meta);
    meta.updateTag({ name: 'description', content: this.brand.tagline });
    meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    const favicon = document.querySelector('link[rel="icon"]');
    favicon?.setAttribute('href', this.brand.faviconUrl);
  }
}
