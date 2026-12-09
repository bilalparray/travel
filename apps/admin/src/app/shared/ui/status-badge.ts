import { Component, computed, input } from '@angular/core';
import { BookingStatus, InquiryStatus, PublicationStatus } from '@tuktuk/shared';

type Status = BookingStatus | InquiryStatus | PublicationStatus;
export const statusPresentation = {
  [PublicationStatus.DRAFT]: ['Draft', 'neutral'],
  [PublicationStatus.PUBLISHED]: ['Published', 'success'],
  [PublicationStatus.ARCHIVED]: ['Archived', 'neutral'],
  [BookingStatus.PENDING]: ['Pending', 'warning'],
  [BookingStatus.CONTACTED]: ['Contacted', 'info'],
  [BookingStatus.CONFIRMED]: ['Confirmed', 'success'],
  [BookingStatus.REJECTED]: ['Rejected', 'danger'],
  [BookingStatus.CANCELLED]: ['Cancelled', 'danger'],
  [BookingStatus.COMPLETED]: ['Completed', 'success'],
  [InquiryStatus.NEW]: ['New', 'info'],
  [InquiryStatus.CLOSED]: ['Closed', 'neutral'],
} satisfies Record<Status, [string, string]>;

@Component({
  selector: 'app-status-badge',
  template: `<span class="admin-badge" [attr.data-tone]="presentation()[1]">{{
    presentation()[0]
  }}</span>`,
})
export class StatusBadge {
  readonly status = input.required<Status>();
  protected readonly presentation = computed(() => statusPresentation[this.status()]);
}
