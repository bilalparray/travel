import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { PublicCatalogue, PublicDetails, PublicSettings } from '@tuktuk/shared';
import { map } from 'rxjs';
import { amount, cardPrice, catalogueLabels, label, nightsLabel } from '../../core/catalogue';
import type { PublicRead } from '../../core/public-api';
import { Breadcrumbs, CardGrid, ImageGallery } from '../../shared/catalogue-ui';
import { ContactContextSource } from '../../core/contact-context';

@Component({
  imports: [RouterLink, Breadcrumbs, CardGrid, ImageGallery, ContactContextSource],
  templateUrl: './catalogue-detail.html',
})
export class CatalogueDetail {
  private readonly security = inject(DomSanitizer);
  protected readonly view = toSignal(
    inject(ActivatedRoute).data.pipe(
      map(
        (data) =>
          data['view'] as {
            kind: PublicCatalogue;
            result: PublicRead<PublicDetails>;
            settings: PublicSettings;
          },
      ),
    ),
    { requireSync: true },
  );
  protected readonly labels = catalogueLabels;
  protected readonly price = cardPrice;
  protected readonly money = amount;
  protected readonly label = label;
  protected readonly nightsLabel = nightsLabel;
  protected readonly videoRequested = signal<string | null>(null);
  protected readonly video = computed(() => {
    const id = this.view().result.data?.youtubeId;
    return id && id === this.videoRequested() && /^[A-Za-z0-9_-]{11}$/.test(id)
      ? this.security.bypassSecurityTrustResourceUrl('https://www.youtube-nocookie.com/embed/' + id)
      : null;
  });
  protected readonly policies = computed(() => {
    const item = this.view().result.data;
    if (item?.kind === 'packages')
      return [
        { name: 'Accommodation', text: item.accommodationDetails },
        { name: 'Transportation', text: item.transportationDetails },
        { name: 'Meals', text: item.mealDetails },
        { name: 'Important information', text: item.importantInformation },
        { name: 'Cancellation policy', text: item.cancellationPolicy },
      ].filter(({ text }) => text);
    if (item?.kind === 'hotels' && item.cancellationPolicy)
      return [{ name: 'Cancellation policy', text: item.cancellationPolicy }];
    if (item?.kind === 'cars')
      return [
        { name: 'Included charges', text: item.includedCharges },
        { name: 'Excluded charges', text: item.excludedCharges },
        { name: 'Rental terms', text: item.termsAndConditions },
      ].filter(({ text }) => text);
    return [];
  });
}
