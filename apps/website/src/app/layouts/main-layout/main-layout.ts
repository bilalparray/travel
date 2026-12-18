import { Component, inject, signal } from '@angular/core';
import { DOCUMENT, ViewportScroller } from '@angular/common';
import { Router, RouterOutlet } from '@angular/router';
import { Header } from '../header/header';
import { Footer } from '../footer/footer';
import { PageContact } from '../../core/contact-context';
import { FloatingContact } from './floating-contact';

@Component({
  imports: [RouterOutlet, Header, Footer, FloatingContact],
  providers: [PageContact],
  template: `
    <app-header [(open)]="menuOpen" />
    @let loading = router.currentNavigation() !== null;
    @if (loading) {
      <div class="route-loader" role="status">
        <span class="sr-only">Loading page</span>
      </div>
    }
    <main id="main-content" tabindex="-1" [attr.aria-busy]="loading ? 'true' : null">
      <router-outlet />
    </main>
    <app-footer />
    <app-floating-contact [menuOpen]="menuOpen()" />
  `,
  styles: `
    .route-loader {
      position: fixed;
      inset: 0 0 auto;
      z-index: 60;
      height: 4px;
      overflow: hidden;
      background: var(--deep-teal);
      pointer-events: none;
    }

    .route-loader::before {
      display: block;
      width: 45%;
      height: 100%;
      background: var(--gold);
      content: '';
      animation: route-progress 1.1s ease-in-out infinite alternate;
    }

    @keyframes route-progress {
      from { transform: translateX(-100%); }
      to { transform: translateX(225%); }
    }

    @media (prefers-reduced-motion: reduce) {
      .route-loader::before {
        width: 100%;
        animation: none;
      }
    }
  `,
})
export class MainLayout {
  protected readonly router = inject(Router);
  protected readonly menuOpen = signal(false);

  constructor() {
    const document = inject(DOCUMENT);
    inject(ViewportScroller).setOffset(() => {
      const header = document.querySelector('app-header');
      return [0, (header?.getBoundingClientRect().height ?? 0) + 16];
    });
  }
}
