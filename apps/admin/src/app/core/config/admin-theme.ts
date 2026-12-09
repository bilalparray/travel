import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';
import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

export const adminPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: 'color-mix(in srgb, var(--brand-primary) 8%, white)',
      100: 'color-mix(in srgb, var(--brand-primary) 15%, white)',
      200: 'color-mix(in srgb, var(--brand-primary) 30%, white)',
      300: 'color-mix(in srgb, var(--brand-primary) 50%, white)',
      400: 'color-mix(in srgb, var(--brand-primary) 70%, white)',
      500: 'var(--brand-primary)',
      600: 'color-mix(in srgb, var(--brand-primary) 75%, black)',
      700: 'color-mix(in srgb, var(--brand-primary) 60%, black)',
      800: 'color-mix(in srgb, var(--brand-primary) 45%, black)',
      900: 'color-mix(in srgb, var(--brand-primary) 30%, black)',
      950: 'color-mix(in srgb, var(--brand-primary) 15%, black)',
    },
    colorScheme: {
      light: {
        primary: {
          color: '{primary.700}',
          contrastColor: '#fff',
          hoverColor: '{primary.800}',
          activeColor: '{primary.900}',
        },
      },
      dark: {
        primary: {
          color: '{primary.300}',
          contrastColor: '#101820',
          hoverColor: '{primary.200}',
          activeColor: '{primary.100}',
        },
      },
    },
  },
});

@Injectable({ providedIn: 'root' })
export class AdminPreferences {
  private readonly document = inject(DOCUMENT);
  private readonly darkMode = signal(this.read('theme') === 'dark');
  private readonly sidebarCollapsed = signal(this.read('sidebar') === 'collapsed');
  readonly dark = this.darkMode.asReadonly();
  readonly collapsed = this.sidebarCollapsed.asReadonly();

  constructor() {
    this.document.documentElement.classList.toggle('admin-dark', this.dark());
  }

  toggleTheme() {
    const dark = !this.dark();
    this.darkMode.set(dark);
    this.document.documentElement.classList.toggle('admin-dark', dark);
    this.write('theme', dark ? 'dark' : 'light');
  }

  toggleSidebar() {
    const collapsed = !this.collapsed();
    this.sidebarCollapsed.set(collapsed);
    this.write('sidebar', collapsed ? 'collapsed' : 'expanded');
  }

  private read(key: string) {
    try {
      return this.document.defaultView?.localStorage.getItem(`admin-ui-${key}`);
    } catch {
      return undefined;
    }
  }

  private write(key: string, value: string) {
    try {
      this.document.defaultView?.localStorage.setItem(`admin-ui-${key}`, value);
    } catch {
      // The current preference remains available in memory.
    }
  }
}
