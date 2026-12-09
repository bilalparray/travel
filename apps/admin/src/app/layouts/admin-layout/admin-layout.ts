import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { filter, firstValueFrom, map, startWith } from 'rxjs';
import { AdminPreferences } from '../../core/config/admin-theme';
import { AuthService } from '../../features/auth/services/auth.service';
import { AdminNotifications } from '../../shared/ui/admin-feedback';
import { Header } from '../header/header';
import { Sidebar } from '../sidebar/sidebar';

@Component({
  imports: [RouterOutlet, Header, Sidebar, ConfirmDialogModule, ToastModule],
  template: `
    <div class="admin-shell" [class.admin-narrow]="preferences.collapsed()">
      <a class="admin-skip" href="#admin-content" (click)="skipToContent($event)"
        >Skip to content</a
      >
      @if (!mobile()) {
        <aside class="admin-sidebar">
          <app-sidebar
            [collapsed]="preferences.collapsed()"
            [signingOut]="signingOut()"
            (logout)="logout()"
          />
        </aside>
      }
      <div class="admin-body">
        <app-header
          [page]="page()"
          [signingOut]="signingOut()"
          [navigationExpanded]="mobile() ? drawerOpen() : !preferences.collapsed()"
          [navigationLabel]="
            mobile()
              ? 'Open navigation'
              : preferences.collapsed()
                ? 'Expand sidebar'
                : 'Collapse sidebar'
          "
          (toggleNavigation)="toggleNavigation()"
          (logout)="logout()"
        />
        <main class="admin-content" id="admin-content" tabindex="-1" #content>
          <router-outlet />
        </main>
      </div>
    </div>
    <dialog
      class="admin-drawer"
      aria-label="Admin navigation"
      #drawer
      (close)="drawerOpen.set(false)"
      (pointerup)="dismissBackdrop($event)"
    >
      <button
        class="admin-icon-button drawer-close"
        type="button"
        aria-label="Close navigation"
        autofocus
        (click)="closeDrawer()"
      >
        <span class="pi pi-times" aria-hidden="true"></span>
      </button>
      @if (mobile()) {
        <app-sidebar [signingOut]="signingOut()" (selected)="closeDrawer()" (logout)="logout()" />
      }
    </dialog>
    <p-confirmdialog />
    <p-toast [breakpoints]="{ '480px': { width: 'calc(100vw - 2rem)' } }" />
  `,
})
export class AdminLayout {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(AdminNotifications);
  protected readonly preferences = inject(AdminPreferences);
  protected readonly drawer = viewChild<ElementRef<HTMLDialogElement>>('drawer');
  protected readonly content = viewChild<ElementRef<HTMLElement>>('content');
  protected readonly drawerOpen = signal(false);
  protected readonly signingOut = signal(false);
  private readonly breakpoints = inject(BreakpointObserver);
  protected readonly mobile = toSignal(
    this.breakpoints.observe('(max-width: 800px)').pipe(
      map(({ matches }) => {
        if (!matches) this.closeDrawer();
        return matches;
      }),
    ),
    { initialValue: this.breakpoints.isMatched('(max-width: 800px)') },
  );
  protected readonly page = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      startWith(null),
      map(() => {
        this.closeDrawer();
        return String(this.route.firstChild?.snapshot?.data['label'] ?? 'Dashboard');
      }),
    ),
    { initialValue: 'Dashboard' },
  );

  protected toggleNavigation() {
    if (!this.mobile()) {
      this.preferences.toggleSidebar();
      return;
    }
    this.drawer()?.nativeElement.showModal();
    this.drawerOpen.set(true);
  }

  protected closeDrawer() {
    const dialog = this.drawer()?.nativeElement;
    if (dialog?.open) dialog.close();
    this.drawerOpen.set(false);
  }

  protected dismissBackdrop(event: PointerEvent) {
    const dialog = this.drawer()?.nativeElement;
    if (!dialog || event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (
      event.clientX < left ||
      event.clientX >= right ||
      event.clientY < top ||
      event.clientY >= bottom
    ) {
      this.closeDrawer();
    }
  }

  protected skipToContent(event: MouseEvent) {
    event.preventDefault();
    this.content()?.nativeElement.focus();
  }

  protected async logout() {
    if (this.signingOut()) return;
    this.closeDrawer();
    this.signingOut.set(true);
    try {
      await firstValueFrom(this.auth.logout());
      await this.router.navigateByUrl('/login');
    } catch {
      this.notifications.show('error', 'Unable to sign out', 'Please try again.');
    } finally {
      this.signingOut.set(false);
    }
  }
}
