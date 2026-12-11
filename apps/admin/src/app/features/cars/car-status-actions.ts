import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CATALOGUE_TRANSITIONS, type CarListItem, type PublicationStatus } from '@tuktuk/shared';
import { finalize } from 'rxjs';
import {
  AdminConfirmation,
  AdminNotifications,
  apiErrorMessage,
} from '../../shared/ui/admin-feedback';
import { CarService } from './car.service';

const labels = { PUBLISHED: 'Publish', DRAFT: 'Unpublish', ARCHIVED: 'Archive' };
@Component({
  selector: 'app-car-status-actions',
  template: `
    @for (next of choices(); track next) {
      <button
        #trigger
        type="button"
        class="admin-action"
        [disabled]="busy()"
        (click)="confirm(trigger, next)"
      >
        {{ labels[next] }}
      </button>
    }
  `,
  styles: [':host { display: contents; }'],
})
export class CarStatusActions {
  readonly car = input.required<CarListItem>();
  readonly changed = output<void>();
  private readonly api = inject(CarService);
  private readonly confirmations = inject(AdminConfirmation);
  private readonly notices = inject(AdminNotifications);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly choices = computed(() => CATALOGUE_TRANSITIONS[this.car().status]);
  protected readonly labels = labels;
  protected readonly busy = signal(false);

  protected confirm(target: HTMLElement, status: PublicationStatus) {
    const { id, name } = this.car();
    const label = labels[status];
    this.confirmations.confirm(
      target,
      label + ' vehicle',
      label + ' “' + name + '”?',
      label,
      () => {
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
              this.notices.show('success', 'Vehicle status updated');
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
