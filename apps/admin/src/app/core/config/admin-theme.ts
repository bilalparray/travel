import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';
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
