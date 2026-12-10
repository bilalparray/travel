import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PACKAGE_TRANSITIONS, type PackageListItem, type PublicationStatus } from '@tuktuk/shared';
import { finalize } from 'rxjs';
import {
  AdminConfirmation,
  AdminNotifications,
  apiErrorMessage,
} from '../../shared/ui/admin-feedback';
import { PackageService } from './package.service';

const labels = { PUBLISHED: 'Publish', DRAFT: 'Unpublish', ARCHIVED: 'Archive' };

@Component({
  selector: 'app-package-status-actions',
  template: `
    @for (status of transitions(); track status) {
      <button
        type="button"
        class="admin-action"
        #trigger
        [disabled]="busy()"
        (click)="confirm(trigger, status)"
      >
        {{ labels[status] }}
      </button>
    }
  `,
  styles: [
    `
      :host {
        display: contents;
      }
    `,
  ],
})
export class PackageStatusActions {
  readonly item = input.required<PackageListItem>();
  readonly changed = output<void>();
  private readonly api = inject(PackageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmation = inject(AdminConfirmation);
  private readonly notifications = inject(AdminNotifications);
  protected readonly busy = signal(false);
  protected readonly labels = labels;
  protected readonly transitions = computed(() => PACKAGE_TRANSITIONS[this.item().status]);

  protected confirm(target: HTMLElement, status: PublicationStatus) {
    const { id, name } = this.item();
    const label = labels[status];
    this.confirmation.confirm(target, `${label} package`, `${label} “${name}”?`, label, () => {
      if (this.busy()) return;
      this.busy.set(true);
      this.api
        .status(id, { status })
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => this.busy.set(false)),
        )
        .subscribe({
          next: () => {
            this.notifications.show('success', 'Package status updated');
            this.changed.emit();
          },
          error: (error: unknown) =>
            this.notifications.show(
              'error',
              'Status update failed',
              apiErrorMessage(error, 'Could not change package status.'),
            ),
        });
    });
  }
}
