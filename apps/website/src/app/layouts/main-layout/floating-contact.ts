import { afterNextRender, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { PageContact } from '../../core/contact-context';
import { callLink, whatsAppLink } from '../../core/contact-links';
import { PublicApi } from '../../core/public-api';

@Component({
  selector: 'app-floating-contact',
  template: `
    @if (phone() || whatsapp()) {
      <div class="contact-space" aria-hidden="true"></div>
      <nav class="contact-dock" [class.menu-open]="menuOpen()" [class.footer-visible]="footerVisible()" aria-label="Direct contact">
        @if (phone(); as url) {
          <a class="contact-call" [href]="url">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M7 3H4a1 1 0 0 0-1 1 17 17 0 0 0 17 17 1 1 0 0 0 1-1v-3l-5-2-2 2a13 13 0 0 1-7-7l2-2-2-5Z"/>
            </svg>
            Call Now
          </a>
        }
        @if (whatsapp(); as url) {
          <a class="contact-whatsapp" [href]="url" target="_blank" rel="noopener noreferrer">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-3.5-.7L4 21l1.4-4.6A8.5 8.5 0 1 1 21 11.5Z"/>
              <path d="m9 8 1 2-.7 1a6 6 0 0 0 3.7 3l1-1 2 1"/>
            </svg>
            WhatsApp
          </a>
        }
      </nav>
    }
  `,
  styles: `
    :host { --dock-height: calc(4.75rem + env(safe-area-inset-bottom, 0px)); }
    .contact-space { height: var(--dock-height); background: #082e2c; }
    .contact-dock {
      position: fixed; z-index: 30; inset: auto 0 0; display: flex; gap: .65rem;
      padding: .75rem max(.75rem, env(safe-area-inset-right, 0px))
        calc(.75rem + env(safe-area-inset-bottom, 0px)) max(.75rem, env(safe-area-inset-left, 0px));
      background: #fff; border-top: 1px solid #d0dfdc; box-shadow: 0 -5px 22px #0e343320;
    }
    .contact-dock a {
      flex: 1; min-height: 3rem; display: inline-flex; justify-content: center; align-items: center;
      gap: .5rem; border-radius: .7rem; padding: .5rem .8rem; color: #fff; font-weight: 700;
      text-decoration: none; font-size: .9rem;
    }
    .contact-dock a:focus-visible { outline: 3px solid #bc7914; outline-offset: 2px; }
    .contact-dock a:hover { filter: brightness(1.15); }
    .contact-dock svg { width: 1.2rem; height: 1.2rem; flex: none; }
    .contact-call { background: #0e3433; }
    .contact-whatsapp { background: #146044; }
    @media (max-width: 1023px) { .contact-dock.menu-open { display: none; } }
    @media (min-width: 1024px) {
      .contact-dock {
        inset: auto 1.5rem 1.5rem auto; padding: 0; display: grid;
        background: transparent; border: 0; box-shadow: none;
      }
      .contact-dock a { justify-content: flex-start; box-shadow: 0 5px 18px #0e34333b; }
      .contact-space, .contact-dock.footer-visible { display: none; }
    }
  `,
})
export class FloatingContact {
  readonly menuOpen = input(false);
  private readonly settings = toSignal(inject(PublicApi).settings);
  private readonly context = inject(PageContact).current;
  protected readonly phone = computed(() => callLink(this.settings()?.phone));
  protected readonly whatsapp = computed(() => whatsAppLink(this.settings()?.whatsapp, this.context()?.context));
  protected readonly footerVisible = signal(false);

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const footer = document.querySelector('app-footer .columns') ?? document.querySelector('app-footer');
      if (!footer) return;
      const observer = new IntersectionObserver(entries => {
        this.footerVisible.set(entries.some(entry => entry.isIntersecting));
      });
      observer.observe(footer);
      destroy.onDestroy(() => observer.disconnect());
    });
  }
}
