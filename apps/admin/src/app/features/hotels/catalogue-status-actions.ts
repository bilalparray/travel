import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CATALOGUE_TRANSITIONS, type PublicationStatus } from '@tuktuk/shared';
import { finalize, type Observable } from 'rxjs';
import {
  AdminConfirmation,
  AdminNotifications,
  apiErrorMessage,
} from '../../shared/ui/admin-feedback';
import { HotelService } from './hotel.service';

const labels = { PUBLISHED: 'Publish', DRAFT: 'Unpublish', ARCHIVED: 'Archive' };

@Component({
  selector: 'app-hotel-status-actions',
  template: `
    @for (next of choices(); track next) {
      <button
        type="button"
        #trigger
        class="admin-action"
        [disabled]="busy()"
        (click)="confirm(trigger, next)"
      >
        {{ labels[next] }}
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
export class HotelStatusActions {
  readonly item = input.required<{ id: string; name: string; status: PublicationStatus }>();
  readonly parentHotelId = input<string>();
  readonly changed = output<void>();
  private readonly api = inject(HotelService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmations = inject(AdminConfirmation);
  private readonly notices = inject(AdminNotifications);
  protected readonly busy = signal(false);
  protected readonly labels = labels;
  protected readonly choices = computed(() => CATALOGUE_TRANSITIONS[this.item().status]);

  protected confirm(target: HTMLElement, status: PublicationStatus) {
    const { id, name } = this.item();
    const hotelId = this.parentHotelId();
    const label = labels[status];
    this.confirmations.confirm(
      target,
      `${label} ${hotelId ? 'room category' : 'hotel'}`,
      `${label} “${name}”?`,
      label,
      () => {
        if (this.busy()) return;
        this.busy.set(true);
        const request: Observable<unknown> = hotelId
          ? this.api.roomStatus(hotelId, id, { status })
          : this.api.status(id, { status });
        request
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.busy.set(false)),
          )
          .subscribe({
            next: () => {
              this.notices.show(
                'success',
                hotelId ? 'Room status updated' : 'Hotel status updated',
              );
              this.changed.emit();
            },
            error: (error: unknown) =>
              this.notices.show(
                'error',
                'Status update failed',
                apiErrorMessage(error, 'Could not change publication status.'),
              ),
          });
      },
    );
  }
}
