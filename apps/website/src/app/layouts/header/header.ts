import { Component, computed, inject, model, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { PublicApi } from '../../core/public-api';
import { PageContact } from '../../core/contact-context';
import { callLink, whatsAppLink } from '../../core/contact-links';
import { resized } from '../../core/image';

const links = [
  { path: '/', label: 'Home' },
  { path: '/destinations', label: 'Destinations' },
  { path: '/packages', label: 'Tour Packages' },
  { path: '/hotels', label: 'Hotels' },
  { path: '/cars', label: 'Car Rentals' },
  { path: '/about', label: 'About Us' },
  { path: '/contact', label: 'Contact' },
  { path: '/track-booking', label: 'Track booking' },
];

@Component({
  selector: 'app-header',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <a class="skip-link" href="#main-content">Skip to content</a>
    <header class="site-header">
      <div class="site-container flex min-h-20 items-center justify-between gap-4">
        @if (settings(); as brand) {
          <a
            routerLink="/"
            (click)="open.set(false)"
            class="flex min-w-0 items-center gap-2.5"
            [attr.aria-label]="brand.name + ' home'"
          >
            @if ((brand.logo?.url || brand.logoUrl) && !logoFailed()) {
              <img
                [src]="logoSource()"
                alt=""
                width="40"
                height="40"
                class="size-10 shrink-0 rounded object-contain"
                (error)="logoFailed.set(true)"
              />
            } @else {
              <span class="brand-mark shrink-0" aria-hidden="true">✦</span>
            }
            <span class="truncate text-xl font-bold tracking-tight">{{ brand.name }}</span>
          </a>
        }
        <button
          #menu
          type="button"
          class="menu-toggle lg:hidden"
          aria-controls="site-navigation"
          [attr.aria-expanded]="open()"
          (click)="open.update(toggle)"
          (keydown.escape)="closeMenu(menu)"
        >
          {{ open() ? 'Close menu' : 'Menu' }}
        </button>
        <nav
          id="site-navigation"
          aria-label="Main navigation"
          class="site-nav"
          [class.menu-open]="open()"
        >
          @for (link of links; track link.path) {
            <a
              [routerLink]="link.path"
              routerLinkActive="active"
              ariaCurrentWhenActive="page"
              [routerLinkActiveOptions]="{ exact: link.path === '/' }"
              (click)="open.set(false)"
              (keydown.escape)="closeMenu(menu)"
              >{{ link.label }}</a
            >
          }
          @if (whatsapp(); as url) {
            <a class="mobile-header-contact" [href]="url" target="_blank" rel="noopener noreferrer"
              (click)="open.set(false)">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-3.5-.7L4 21l1.4-4.6A8.5 8.5 0 1 1 21 11.5Z"/>
                <path d="m9 8 1 2-.7 1a6 6 0 0 0 3.7 3l1-1 2 1"/>
              </svg>
              WhatsApp
            </a>
          } @else if (phone(); as url) {
            <a class="mobile-header-contact" [href]="url" (click)="open.set(false)">Call Us</a>
          }
        </nav>
        @if (whatsapp(); as url) {
          <a class="header-contact" [href]="url" target="_blank" rel="noopener noreferrer">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-3.5-.7L4 21l1.4-4.6A8.5 8.5 0 1 1 21 11.5Z"/>
              <path d="m9 8 1 2-.7 1a6 6 0 0 0 3.7 3l1-1 2 1"/>
            </svg>
            WhatsApp
          </a>
        } @else if (phone(); as url) {
          <a class="header-contact" [href]="url">Call Us</a>
        }
      </div>
    </header>
  `,
})
export class Header {
  protected readonly links = links;
  protected readonly settings = toSignal(inject(PublicApi).settings);
  protected readonly logoSource = computed(() => resized(this.settings()?.logo?.url || this.settings()?.logoUrl || '', 160));
  private readonly context = inject(PageContact).current;
  protected readonly whatsapp = computed(() => whatsAppLink(this.settings()?.whatsapp, this.context()?.context));
  protected readonly phone = computed(() => callLink(this.settings()?.phone));
  readonly open = model(false);
  protected readonly logoFailed = signal(false);
  protected readonly toggle = (value: boolean) => !value;

  protected closeMenu(button: HTMLButtonElement) {
    if (!this.open()) return;
    this.open.set(false);
    button.focus();
  }
}
