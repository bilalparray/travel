import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { PublicApi } from '../../core/public-api';
import { PageContact } from '../../core/contact-context';
import { callLink, whatsAppLink } from '../../core/contact-links';
import { resized } from '../../core/image';

@Component({
  selector: 'app-footer',
  imports: [RouterLink],
  templateUrl: './footer.html',
  styleUrls: ['./footer.css'],
})
export class Footer {
  protected readonly settings = toSignal(inject(PublicApi).settings);
  protected readonly imageUrl = resized;
  protected readonly logoSource = computed(() => {
    const brand = this.settings();
    const url = brand?.logo?.url || brand?.logoUrl;
    return url ? resized(url, 480) : null;
  });
  private readonly context = inject(PageContact).current;
  protected readonly call = computed(() => callLink(this.settings()?.phone));
  protected readonly whatsapp = computed(() => whatsAppLink(this.settings()?.whatsapp, this.context()?.context));
  protected readonly year = new Date().getUTCFullYear();
  protected readonly socials = [
    { key: 'facebook', label: 'Facebook', path: 'M14 22v-9h3l.5-3H14V8c0-1 .3-2 2-2h2V3l-3-.2c-3 0-5 1.8-5 5V10H7v3h3v9z' },
    { key: 'instagram', label: 'Instagram', path: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0z M17.5 6.5h.01' },
    { key: 'youtube', label: 'YouTube', path: 'M5 5.5c4-.7 10-.7 14 0 2 .4 2.5 2.4 2.5 6.5s-.5 6.1-2.5 6.5c-4 .7-10 .7-14 0-2-.4-2.5-2.4-2.5-6.5S3 5.9 5 5.5z M10 9l5 3-5 3z' },
  ] as const;
}
