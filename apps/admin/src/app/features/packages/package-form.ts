import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormBuilder,
  FormControl,
  ReactiveFormsModule,
  Validators,
  type ValidatorFn,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TabsModule } from 'primeng/tabs';
import { finalize } from 'rxjs';
import {
  DESTINATION_SLUG_PATTERN,
  generateDestinationSlug,
  PACKAGE_COLLECTION_LIMIT,
  PACKAGE_PRICE_PATTERN,
  PackageCategory,
  PricingType,
  type CreatePackageRequest,
  type DestinationListItem,
  type GalleryChange,
  type PackageDetails,
} from '@tuktuk/shared';
import { AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { GalleryEditor } from '../media/gallery-editor';
import { DestinationPicker } from '../destinations/destination-picker';
import { itineraryDay, PackageItineraryEditor, requiredText } from './package-itinerary-editor';
import { PackageService } from './package.service';

const fieldGroups = {
  basic: [
    'name',
    'slug',
    'category',
    'durationNights',
    'minTravellers',
    'maxTravellers',
    'summary',
    'description',
  ],
  itinerary: ['days'],
  pricing: ['pricingType', 'startingPrice', 'discountedPrice', 'currencyCode'],
  gallery: [],
  policies: [
    'inclusions',
    'exclusions',
    'accommodationDetails',
    'transportationDetails',
    'mealDetails',
    'importantInformation',
    'cancellationPolicy',
  ],
  seo: ['seoTitle', 'seoDescription', 'youtubeUrl'],
} as const;
type Tab = keyof typeof fieldGroups;
type Destination = Pick<DestinationListItem, 'id' | 'name' | 'status'>;

function integer(min: number, optional = false): ValidatorFn {
  return (control) =>
    (optional && control.value === null) ||
    (Number.isInteger(control.value) && control.value >= min && control.value <= 32767)
      ? null
      : { integer: true };
}
const nullable = (value: string) => value.trim() || null;
const minorUnits = (amount: string) => {
  const [whole, fraction = ''] = amount.split('.');
  return BigInt(whole + fraction.padEnd(2, '0'));
};
const terms = (value: string) =>
  value
    .split('\n')
    .map((part) => part.trim())
    .filter(Boolean);
const termLimits: ValidatorFn = (control) => {
  const values = terms(control.value);
  return values.length <= PACKAGE_COLLECTION_LIMIT && values.every((value) => value.length <= 500)
    ? null
    : { terms: true };
};

@Component({
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TabsModule,
    ErrorState,
    LoadingState,
    PageHeader,
    StatusBadge,
    GalleryEditor,
    DestinationPicker,
    PackageItineraryEditor,
  ],
  templateUrl: './package-form.html',
  styleUrl: './packages.css',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class PackageForm {
  private readonly api = inject(PackageService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly notices = inject(AdminNotifications);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');
  protected readonly loading = signal(!!this.id);
  protected readonly saving = signal(false);
  protected readonly uploading = signal(false);
  protected readonly submitted = signal(false);
  protected readonly problemTab = signal<Tab | null>(null);
  protected readonly error = signal('');
  protected readonly loadError = signal('');
  protected readonly row = signal<PackageDetails | null>(null);
  protected readonly tab = signal<string | number>('basic');
  protected readonly galleryChange = signal<GalleryChange | null>(null);
  protected readonly destinations = signal<Destination[]>([]);
  protected readonly destinationChanged = signal(false);
  protected readonly categories = Object.values(PackageCategory);
  protected readonly policyFields = [
    { key: 'accommodationDetails', label: 'Accommodation details' },
    { key: 'transportationDetails', label: 'Transportation details' },
    { key: 'mealDetails', label: 'Meal details' },
    { key: 'importantInformation', label: 'Important information' },
    { key: 'cancellationPolicy', label: 'Cancellation policy' },
  ] as const;
  protected readonly form = this.fb.group({
    name: ['', requiredText(180)],
    slug: [
      '',
      [
        Validators.required,
        Validators.pattern(DESTINATION_SLUG_PATTERN),
        Validators.maxLength(160),
      ],
    ],
    category: this.fb.control<PackageCategory>(PackageCategory.OTHER),
    durationNights: new FormControl<number | null>(0, integer(0)),
    minTravellers: new FormControl<number | null>(null, integer(1, true)),
    maxTravellers: new FormControl<number | null>(null, integer(1, true)),
    summary: ['', Validators.maxLength(8000)],
    description: ['', Validators.maxLength(8000)],
    pricingType: this.fb.control<PricingType>(PricingType.PER_PERSON),
    startingPrice: ['', Validators.pattern(PACKAGE_PRICE_PATTERN)],
    discountedPrice: ['', Validators.pattern(PACKAGE_PRICE_PATTERN)],
    currencyCode: ['INR', Validators.pattern(/^[A-Za-z]{3}$/)],
    inclusions: ['', termLimits],
    exclusions: ['', termLimits],
    accommodationDetails: ['', Validators.maxLength(8000)],
    transportationDetails: ['', Validators.maxLength(8000)],
    mealDetails: ['', Validators.maxLength(8000)],
    importantInformation: ['', Validators.maxLength(8000)],
    cancellationPolicy: ['', Validators.maxLength(8000)],
    youtubeUrl: ['', Validators.maxLength(2048)],
    seoTitle: ['', Validators.maxLength(70)],
    seoDescription: ['', Validators.maxLength(180)],
    isFeatured: false,
    days: new FormArray<ReturnType<typeof itineraryDay>>([]),
  });

  constructor() {
    if (this.id) this.load();
    else
      this.form.controls.name.valueChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((name) => {
          if (!this.form.controls.slug.dirty)
            this.form.controls.slug.setValue(generateDestinationSlug(name));
        });
  }

  protected load() {
    if (!this.id) return;
    this.loading.set(true);
    this.loadError.set('');
    this.api
      .get(this.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (row) => {
          this.row.set(row);
          const {
            summary,
            description,
            accommodationDetails,
            transportationDetails,
            mealDetails,
            importantInformation,
            cancellationPolicy,
            seoTitle,
            seoDescription,
            youtubeUrl,
            startingPrice,
            discountedPrice,
            currencyCode,
          } = row;
          this.form.patchValue({
            ...row,
            summary: summary ?? '',
            description: description ?? '',
            accommodationDetails: accommodationDetails ?? '',
            transportationDetails: transportationDetails ?? '',
            mealDetails: mealDetails ?? '',
            importantInformation: importantInformation ?? '',
            cancellationPolicy: cancellationPolicy ?? '',
            seoTitle: seoTitle ?? '',
            seoDescription: seoDescription ?? '',
            youtubeUrl: youtubeUrl ?? '',
            startingPrice: startingPrice ?? '',
            discountedPrice: discountedPrice ?? '',
            currencyCode: currencyCode ?? 'INR',
            inclusions: row.inclusions.join('\n'),
            exclusions: row.exclusions.join('\n'),
          });
          this.form.controls.days.clear();
          for (const day of row.itinerary) this.form.controls.days.push(itineraryDay(day));
          this.destinations.set(
            row.destinations.map(({ destinationId, name, status }) => ({
              id: destinationId,
              name,
              status,
            })),
          );
          if (row.publishedAt) this.form.controls.slug.disable();
          this.form.markAsPristine();
        },
        error: (error: unknown) =>
          this.loadError.set(apiErrorMessage(error, 'Could not load the package.')),
      });
  }

  protected invalid(tab: Tab) {
    return (
      this.submitted() &&
      (this.problemTab() === tab || fieldGroups[tab].some((key) => this.form.controls[key].invalid))
    );
  }
  protected pick(destination: Destination) {
    if (
      this.destinations().length >= PACKAGE_COLLECTION_LIMIT ||
      this.selectedIds().includes(destination.id)
    )
      return;
    this.destinations.update((items) => [...items, destination]);
    this.destinationChanged.set(true);
  }
  protected selectedIds() {
    return this.destinations().map(({ id }) => id);
  }
  protected removeDestination(destination: Destination) {
    if (
      this.form.controls.days.controls.some(
        (day) => day.controls.destinationId.value === destination.id,
      )
    ) {
      this.notices.show(
        'warn',
        'Destination is in the itinerary',
        'Change the itinerary destination before removing it.',
      );
      return;
    }
    this.destinations.update((items) => items.filter(({ id }) => id !== destination.id));
    this.destinationChanged.set(true);
  }
  protected moveDestination(index: number, offset: number) {
    const items = [...this.destinations()];
    const [moved] = items.splice(index, 1);
    if (!moved) return;
    items.splice(index + offset, 0, moved);
    this.destinations.set(items);
    this.destinationChanged.set(true);
  }

  protected save() {
    if (this.saving() || this.loading() || this.uploading()) return;
    this.error.set('');
    this.problemTab.set(null);
    this.submitted.set(true);
    this.form.markAllAsTouched();
    const invalid = (Object.keys(fieldGroups) as Tab[]).find((tab) => this.invalid(tab));
    if (invalid) {
      this.tab.set(invalid);
      this.error.set('Review the highlighted fields before saving.');
      this.document.defaultView?.requestAnimationFrame(() =>
        this.document
          .querySelector<HTMLElement>('p-tabpanel:not([hidden]) .ng-invalid[formcontrolname]')
          ?.focus(),
      );
      return;
    }
    const {
      days,
      name,
      slug,
      startingPrice,
      discountedPrice,
      currencyCode,
      inclusions,
      exclusions,
      ...fields
    } = this.form.getRawValue();
    if (
      discountedPrice &&
      (!startingPrice || minorUnits(discountedPrice) > minorUnits(startingPrice))
    ) {
      this.review('pricing', 'A discounted price requires a starting price and cannot exceed it.');
      return;
    }
    if (
      fields.minTravellers !== null &&
      fields.maxTravellers !== null &&
      fields.minTravellers > fields.maxTravellers
    ) {
      this.review('basic', 'Minimum travellers cannot exceed maximum travellers.');
      return;
    }
    if (days.length > (fields.durationNights ?? 0) + 1) {
      this.review('itinerary', 'The itinerary has more days than the package duration allows.');
      return;
    }
    const row = this.row();
    const gallery = this.galleryChange();
    const draft: CreatePackageRequest = {
      ...fields,
      name: name.trim(),
      durationNights: fields.durationNights ?? 0,
      ...(row?.publishedAt ? {} : { slug: slug.trim() }),
      startingPrice: nullable(startingPrice),
      discountedPrice: nullable(discountedPrice),
      currencyCode: startingPrice ? nullable(currencyCode)?.toUpperCase() : null,
      ...(this.destinationChanged() ? { destinationIds: this.selectedIds() } : {}),
      ...(this.form.controls.days.dirty
        ? {
            itinerary: days.map(({ id, title, description, destinationId }) => ({
              ...(id ? { id } : {}),
              title,
              description,
              destinationId: destinationId || null,
            })),
          }
        : {}),
      ...(!row || this.form.controls.inclusions.dirty ? { inclusions: terms(inclusions) } : {}),
      ...(!row || this.form.controls.exclusions.dirty ? { exclusions: terms(exclusions) } : {}),
      ...(gallery ? { gallery } : {}),
    };
    this.saving.set(true);
    const request = row
      ? this.api.update(row.id, { ...draft, expectedUpdatedAt: row.updatedAt })
      : this.api.create(draft);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.form.markAsPristine();
          this.galleryChange.set(null);
          this.destinationChanged.set(false);
          this.saving.set(false);
          this.notices.show('success', row ? 'Package updated' : 'Draft package created');
          void this.router.navigate(['/packages', updated.id], { queryParamsHandling: 'preserve' });
        },
        error: (error: unknown) =>
          this.error.set(apiErrorMessage(error, 'Could not save the package.')),
      });
  }

  private dirty() {
    return this.form.dirty || this.destinationChanged() || this.galleryChange() !== null;
  }
  private review(tab: Tab, message: string) {
    this.problemTab.set(tab);
    this.tab.set(tab);
    this.error.set(message);
  }
  canLeave() {
    return (
      !this.saving() &&
      !this.uploading() &&
      (!this.dirty() ||
        this.document.defaultView?.confirm(
          'Discard unsaved package changes? Uploaded images remain in the media library.',
        ) === true)
    );
  }
  protected beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty() || this.saving() || this.uploading()) event.preventDefault();
  }
}
