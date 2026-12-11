import { DOCUMENT } from '@angular/common';
import { inject, Injectable, RESPONSE_INIT } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { PublicApi } from './public-api';

@Injectable({ providedIn: 'root' })
export class SiteSeo {
  private readonly document = inject(DOCUMENT);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly response = inject(RESPONSE_INIT, { optional: true });
  private readonly runtime = inject(PublicApi).runtime;

  apply(options: {
    title: string;
    description: string;
    brand: string;
    path: string;
    image?: string;
    favicon?: string | null;
    status?: number;
    noindex?: boolean;
  }) {
    const title = options.title + ' | ' + options.brand;
    const description = options.description.replace(/\s+/g, ' ').trim().slice(0, 180);
    this.title.setTitle(title);
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({
      name: 'robots',
      content:
        this.runtime.indexing && !options.noindex && !options.status
          ? 'index, follow'
          : 'noindex, nofollow',
    });
    this.meta.updateTag({ property: 'og:title', content: title });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:type', content: 'website' });
    this.meta.updateTag({
      name: 'twitter:card',
      content: options.image ? 'summary_large_image' : 'summary',
    });
    const origin = this.runtime.canonicalOrigin;
    const canonical = !options.status && origin ? new URL(options.path, origin).href : null;
    const previous = this.document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) {
      const link = previous ?? this.document.createElement('link');
      link.rel = 'canonical';
      link.href = canonical;
      if (!previous) this.document.head.appendChild(link);
      this.meta.updateTag({ property: 'og:url', content: canonical });
    } else {
      if (previous) this.document.head.removeChild(previous);
      this.meta.removeTag('property="og:url"');
    }
    if (options.image) this.meta.updateTag({ property: 'og:image', content: options.image });
    else this.meta.removeTag('property="og:image"');
    const favicon = this.document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon) favicon.href = options.favicon ?? '/favicon.ico';
    if (this.response && options.status) this.response.status = options.status;
  }
}
