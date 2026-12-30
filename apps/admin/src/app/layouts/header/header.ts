import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MenuModule } from 'primeng/menu';
import { AdminPreferences } from '../../core/config/admin-theme';
import { AuthService } from '../../features/auth/services/auth.service';

@Component({
  selector: 'app-header',
  imports: [RouterLink, MenuModule],
  template: `
    <header class="admin-toolbar">
      <button
        type="button"
        class="admin-icon-button"
        [attr.aria-label]="navigationLabel()"
        [attr.aria-expanded]="navigationExpanded()"
        (click)="toggleNavigation.emit()"
      >
        <span class="pi pi-bars" aria-hidden="true"></span>
      </button>
      <nav class="admin-breadcrumb" aria-label="Breadcrumb">
        @if (page() !== 'Dashboard') {
          <a routerLink="/dashboard">Dashboard</a>
          <span class="pi pi-angle-right" aria-hidden="true"></span>
        }
        <span aria-current="page">{{ page() }}</span>
      </nav>
      <button
        class="admin-icon-button"
        type="button"
        [attr.aria-label]="preferences.dark() ? 'Switch to light mode' : 'Switch to dark mode'"
        (click)="preferences.toggleTheme()"
      >
        <span [class]="preferences.dark() ? 'pi pi-sun' : 'pi pi-moon'" aria-hidden="true"></span>
      </button>
      @if (admin(); as account) {
        <button
          class="admin-profile"
          type="button"
          [attr.aria-label]="'Account for ' + account.displayName + ', ' + account.role"
          aria-haspopup="menu"
          [attr.aria-expanded]="accountMenu.visible"
          (click)="accountMenu.toggle($event)"
        >
          <span class="admin-avatar" aria-hidden="true">{{ initials() }}</span>
          <span class="admin-profile-name"
            >{{ account.displayName }}<small>{{ account.role.toLowerCase() }}</small></span
          >
          <span class="pi pi-angle-down" aria-hidden="true"></span>
        </button>
      }
      <p-menu
        #accountMenu
        [popup]="true"
        appendTo="body"
        styleClass="admin-account-menu"
        [model]="accountActions()"
      >
        <ng-template #start>
          @if (admin(); as account) {
            <div class="admin-account-details">
              {{ account.displayName }}<small>{{ account.role.toLowerCase() }}</small>
            </div>
          }
        </ng-template>
      </p-menu>
    </header>
  `,
})
export class Header {
  protected readonly admin = inject(AuthService).admin;
  protected readonly preferences = inject(AdminPreferences);
  protected readonly initials = computed(() =>
    (
      this.admin()
        ?.displayName.trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => Array.from(word)[0])
        .join('') || 'A'
    ).toUpperCase(),
  );
  protected readonly accountActions = computed(() => [
    {
      label: 'Logout',
      icon: 'pi pi-sign-out',
      disabled: this.signingOut(),
      command: () => this.logout.emit(),
    },
  ]);
  readonly page = input.required<string>();
  readonly navigationLabel = input.required<string>();
  readonly navigationExpanded = input.required<boolean>();
  readonly signingOut = input(false);
  readonly logout = output<void>();
  readonly toggleNavigation = output<void>();
}
