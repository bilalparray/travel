import { Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  DESTINATION_TRANSITIONS,
  type DestinationListItem,
  type PublicationStatus,
} from '@tuktuk/shared';
import { finalize } from 'rxjs';
import {
  AdminConfirmation,
  AdminNotifications,
  apiErrorMessage,
} from '../../shared/ui/admin-feedback';
import { DestinationService } from './destination.service';

const labels = { PUBLISHED: 'Publish', DRAFT: 'Unpublish', ARCHIVED: 'Archive' };

@Component({
  selector: 'app-destination-status-actions',
  template: `
    @for (status of transitions(); track status) {
      <button
        #trigger
        type="button"
        class="admin-action"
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
export class DestinationStatusActions {
  readonly destination = input.required<DestinationListItem>();
  readonly changed = output<void>();
  private readonly api = inject(DestinationService);
  private readonly confirmation = inject(AdminConfirmation);
  private readonly notifications = inject(AdminNotifications);
  private readonly untilDestroyed = takeUntilDestroyed();
  protected readonly labels = labels;
  protected readonly busy = signal(false);
  protected readonly transitions = computed(
    () => DESTINATION_TRANSITIONS[this.destination().status],
  );

  protected confirm(trigger: HTMLElement, status: PublicationStatus) {
    const { id, name } = this.destination();
    const action = labels[status];
    this.confirmation.confirm(
      trigger,
      `${action} destination`,
      `${action} “${name}”?`,
      action,
      () => {
        if (this.busy()) return;
        this.busy.set(true);
        this.api
          .changeStatus(id, { status })
          .pipe(
            this.untilDestroyed,
            finalize(() => this.busy.set(false)),
          )
          .subscribe({
            next: () => {
              this.notifications.show('success', 'Destination status updated');
              this.changed.emit();
            },
            error: (error: unknown) =>
              this.notifications.show(
                'error',
                'Status update failed',
                apiErrorMessage(error, 'Could not change the destination status.'),
              ),
          });
      },
    );
  }
}
