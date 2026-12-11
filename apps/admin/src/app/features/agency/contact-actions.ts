import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-contact-actions',
  template: `
    <div class="flex flex-wrap gap-2">
      @if (mobile(); as number) {
        <a class="admin-action" [href]="'tel:' + number">Call</a>
        <a class="admin-action" [href]="'https://wa.me/' + number.slice(1)" target="_blank" rel="noopener noreferrer">WhatsApp</a>
      }
      @if (mailbox(); as address) {
        <a class="admin-action" [href]="'mailto:' + address">Email</a>
      }
    </div>
  `,
})
export class ContactActions {
  readonly phone = input<string | null>(null);
  readonly email = input<string | null>(null);
  protected readonly mobile = computed(() => {
    const number = this.phone()?.replace(/[\s().-]/g, '');
    return number && /^\+[1-9]\d{7,14}$/.test(number) ? number : null;
  });
  protected readonly mailbox = computed(() => {
    const address = this.email();
    return address && /^[\w.!#$%&'*+/=?^\x60{|}~-]+@[\w.-]+\.[a-z]{2,}$/i.test(address)
      ? encodeURIComponent(address) : null;
  });
}
