import { Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TooltipModule } from 'primeng/tooltip';
import { AdminBrand } from '../../core/config/admin-brand';
import { visibleNavigation } from '../../core/config/navigation';
import { AuthService } from '../../features/auth/services/auth.service';

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive, TooltipModule],
  template: `
    <div class="sidebar-inner" [class.sidebar-collapsed]="collapsed()">
      <a
        class="sidebar-brand"
        routerLink="/dashboard"
        [attr.aria-label]="brand().name + ' dashboard'"
        (click)="selected.emit()"
      >
        @if (brand().logoUrl; as url) {
          @if (logoFailed() !== url) {
            <img [src]="url" alt="" (error)="logoFailed.set(url)" />
          } @else {
            <span class="pi pi-compass" aria-hidden="true"></span>
          }
        } @else {
          <span class="pi pi-compass" aria-hidden="true"></span>
        }
        <span class="sidebar-label break-words min-w-0">{{ brand().name }}<small>Administration</small></span>
      </a>
      <nav aria-label="Admin navigation">
        @for (group of groups(); track group.label) {
          <section class="sidebar-group" [attr.aria-label]="group.label">
            <p class="sidebar-group-label" aria-hidden="true">{{ group.label }}</p>
            @for (link of group.links; track link.path) {
              <a
                class="sidebar-link"
                [routerLink]="'/' + link.path"
                routerLinkActive="is-active"
                ariaCurrentWhenActive="page"
                [attr.aria-label]="link.label"
                [pTooltip]="collapsed() ? link.label : ''"
                tooltipPosition="right"
                tooltipEvent="both"
                appendTo="body"
                (click)="selected.emit()"
              >
                <span [class]="'pi ' + link.icon" aria-hidden="true"></span>
                <span class="sidebar-label">{{ link.label }}</span>
              </a>
            }
          </section>
        }
        <section class="sidebar-group sidebar-account" aria-label="Account">
          <p class="sidebar-group-label" aria-hidden="true">Account</p>
          <button
            class="sidebar-link"
            type="button"
            aria-label="Logout"
            [disabled]="signingOut()"
            [pTooltip]="collapsed() ? 'Logout' : ''"
            tooltipPosition="right"
            tooltipEvent="both"
            appendTo="body"
            (click)="logout.emit()"
          >
            <span class="pi pi-sign-out" aria-hidden="true"></span
            ><span class="sidebar-label">Logout</span>
          </button>
        </section>
      </nav>
    </div>
  `,
})
export class Sidebar {
  private readonly auth = inject(AuthService);
  protected readonly brand = inject(AdminBrand).value;
  protected readonly logoFailed = signal<string | null>(null);
  protected readonly groups = computed(() => visibleNavigation(this.auth.admin()?.role));
  readonly collapsed = input(false);
  readonly signingOut = input(false);
  readonly selected = output<void>();
  readonly logout = output<void>();
}
