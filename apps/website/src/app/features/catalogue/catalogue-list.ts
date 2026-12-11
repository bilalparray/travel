import { Component, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  HotelCategory,
  PackageCategory,
  type PublicCatalogue,
  type PublicPage,
} from '@tuktuk/shared';
import { debounceTime, filter, map } from 'rxjs';
import { catalogueDescriptions, catalogueLabels, label } from '../../core/catalogue';
import type { PublicRead } from '../../core/public-api';
import { Breadcrumbs, CardGrid } from '../../shared/catalogue-ui';

@Component({
  imports: [Breadcrumbs, CardGrid, ReactiveFormsModule, RouterLink],
  templateUrl: './catalogue-list.html',
})
export class CatalogueList {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly view = toSignal(
    this.route.data.pipe(
      map(
        (data) =>
          data['view'] as {
            kind: PublicCatalogue;
            result: PublicRead<PublicPage>;
            params: Record<string, string>;
          },
      ),
    ),
    { requireSync: true },
  );
  protected readonly search = new FormControl(this.view().params['search'] ?? '', {
    nonNullable: true,
  });
  protected readonly labels = catalogueLabels;
  protected readonly descriptions = catalogueDescriptions;
  protected readonly label = label;
  protected readonly packageCategories = Object.values(PackageCategory);
  protected readonly hotelCategories = Object.values(HotelCategory);

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const search = params.get('search') ?? '';
      if (search !== this.search.value) this.search.setValue(search, { emitEvent: false });
    });
    this.search.valueChanges
      .pipe(
        debounceTime(350),
        map((value) => value.trim().slice(0, 120)),
        filter((value) => value !== (this.route.snapshot.queryParamMap.get('search') ?? '')),
        takeUntilDestroyed(),
      )
      .subscribe((value) => this.setFilter('search', value, true));
  }

  protected setFilter(name: string, value: string, replaceUrl = false) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      queryParams: { [name]: value || null, page: null },
      replaceUrl,
    });
  }
}
