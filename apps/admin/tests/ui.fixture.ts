import { Component, inject, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { adminPreset } from '../src/app/core/config/admin-preset';
import { AdminConfirmation, AdminNotifications } from '../src/app/shared/ui/admin-feedback';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../src/app/shared/ui/states';
import { StatusBadge } from '../src/app/shared/ui/status-badge';

@Component({
  selector: 'app-root',
  imports: [
    ConfirmDialogModule,
    ToastModule,
    PageHeader,
    EmptyState,
    ErrorState,
    LoadingState,
    StatusBadge,
  ],
  template: `
    <main class="admin-content">
      <app-page-header title="UI fixture" description="Shared admin components">
        <button type="button">Header action</button>
      </app-page-header>
      <app-empty-state title="No results" description="Clear your filters to search again.">
        <button type="button">Clear filters</button>
      </app-empty-state>
      <app-loading-state label="Loading page" />
      <app-loading-state mode="inline" label="Loading inline" />
      <app-loading-state mode="table" label="Loading rows" />
      <app-error-state
        message="Could not load results."
        [canRetry]="true"
        (retry)="retried.set(true)"
      />
      @if (retried()) {
        <p>Retried</p>
      }
      <app-status-badge status="PUBLISHED" />
      <app-status-badge status="PENDING" />
      <app-status-badge status="NEW" />
      <button #archive type="button" (click)="confirm(archive)">Archive</button>
    </main>
    <p-confirmdialog />
    <p-toast />
  `,
})
class Fixture {
  private readonly confirmation = inject(AdminConfirmation);
  private readonly notifications = inject(AdminNotifications);
  protected readonly retried = signal(false);

  protected confirm(trigger: HTMLElement) {
    this.confirmation.confirm(
      trigger,
      'Archive record?',
      'This record will be archived.',
      'Archive record',
      () => {
        this.notifications.show('success', 'Record archived');
      },
    );
  }
}

document.documentElement.style.setProperty('--brand-primary', '#0d9488');
void bootstrapApplication(Fixture, {
  providers: [
    ConfirmationService,
    MessageService,
    providePrimeNG({ theme: { preset: adminPreset } }),
  ],
});
