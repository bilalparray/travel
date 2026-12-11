import { Component, inject, model, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { PublicApi } from '../../core/public-api';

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
                [src]="brand.logo?.url || brand.logoUrl"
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
        </nav>
      </div>
    </header>
  `,
})
export class Header {
  protected readonly links = links;
  protected readonly settings = toSignal(inject(PublicApi).settings);
  readonly open = model(false);
  protected readonly logoFailed = signal(false);
  protected readonly toggle = (value: boolean) => !value;

  protected closeMenu(button: HTMLButtonElement) {
    if (!this.open()) return;
    this.open.set(false);
    button.focus();
  }
}
