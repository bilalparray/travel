import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  type AbstractControl,
  FormBuilder,
  FormControl,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  CATALOGUE_PRICE_PATTERN,
  CarPricingType,
  CarTransmission,
  DESTINATION_SLUG_PATTERN,
  generateDestinationSlug,
  type CarCategoryOption,
  type CarDetails,
  type CreateCarRequest,
  type GalleryChange,
} from '@tuktuk/shared';
import { TabsModule } from 'primeng/tabs';
import { finalize, forkJoin, of } from 'rxjs';
import { AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { GalleryEditor } from '../media/gallery-editor';
import { CarService, pricingLabels } from './car.service';

const nonblank = (control: AbstractControl<string>) =>
  control.value.trim() ? null : { required: true };
const capacity = (minimum: number) => (control: AbstractControl<number | null>) =>
  control.value !== null &&
  Number.isInteger(control.value) &&
  control.value >= minimum &&
  control.value <= 32767
    ? null
    : { capacity: true };
const https = (control: AbstractControl<string>) => {
  const value = control.value.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? null : { https: true };
  } catch {
    return { https: true };
  }
};

const tabs = [
  {
    id: 'basic',
    label: 'Basic details',
    fields: ['name', 'slug', 'vehicleCategoryId', 'description'],
  },
  {
    id: 'specifications',
    label: 'Specifications',
    fields: ['manufacturer', 'model', 'seats', 'luggageCapacity', 'transmission'],
  },
  { id: 'pricing', label: 'Pricing', fields: ['startingPrice', 'currencyCode'] },
  { id: 'gallery', label: 'Gallery', fields: ['youtubeUrl'] },
  {
    id: 'policies',
    label: 'Policies',
    fields: ['includedCharges', 'excludedCharges', 'termsAndConditions'],
  },
  { id: 'seo', label: 'SEO', fields: ['seoTitle', 'seoDescription'] },
] as const;

@Component({
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TabsModule,
    GalleryEditor,
    ErrorState,
    LoadingState,
    PageHeader,
  ],
  templateUrl: './car-form.html',
  styleUrl: '../hotels/hotels.css',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class CarForm {
  private readonly api = inject(CarService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly notices = inject(AdminNotifications);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');
  protected readonly row = signal<CarDetails | null>(null);
  protected readonly categories = signal<CarCategoryOption[]>([]);
  protected readonly galleryChange = signal<GalleryChange | null>(null);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly uploading = signal(false);
  protected readonly error = signal('');
  protected readonly loadError = signal('');
  protected readonly activeTab = signal<string | number>('basic');
  protected readonly tabs = tabs;
  protected readonly pricingLabels = pricingLabels;
  protected readonly pricingTypes = Object.values(CarPricingType);
  protected readonly form = this.fb.group({
    name: ['', [nonblank, Validators.maxLength(180)]],
    slug: [
      '',
      [
        Validators.required,
        Validators.pattern(DESTINATION_SLUG_PATTERN),
        Validators.maxLength(160),
      ],
    ],
    vehicleCategoryId: ['', Validators.required],
    description: ['', Validators.maxLength(8000)],
    isFeatured: [false],
    manufacturer: ['', [nonblank, Validators.maxLength(120)]],
    model: ['', [nonblank, Validators.maxLength(120)]],
    seats: new FormControl<number | null>(null, capacity(1)),
    luggageCapacity: new FormControl<number | null>(null, capacity(0)),
    transmission: this.fb.control<CarTransmission>(CarTransmission.MANUAL),
    hasAc: [false],
    driverIncluded: [false],
    pricingType: this.fb.control<CarPricingType>(CarPricingType.ON_REQUEST),
    startingPrice: ['', Validators.pattern(CATALOGUE_PRICE_PATTERN)],
    currencyCode: ['INR', Validators.pattern(/^[A-Za-z]{3}$/)],
    includedCharges: ['', Validators.maxLength(8000)],
    excludedCharges: ['', Validators.maxLength(8000)],
    termsAndConditions: ['', Validators.maxLength(8000)],
    youtubeUrl: ['', [https, Validators.maxLength(2048)]],
    seoTitle: ['', Validators.maxLength(70)],
    seoDescription: ['', Validators.maxLength(180)],
  });

  constructor() {
    if (!this.id)
      this.form.controls.name.valueChanges.pipe(takeUntilDestroyed()).subscribe((name) => {
        if (!this.form.controls.slug.dirty)
          this.form.controls.slug.setValue(generateDestinationSlug(name));
      });
    this.form.controls.pricingType.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.syncPrice());
    this.load();
  }

  protected load() {
    this.loading.set(true);
    this.loadError.set('');
    forkJoin({ categories: this.api.categories(), row: this.id ? this.api.get(this.id) : of(null) })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ categories, row }) => {
          this.categories.set(categories);
          this.row.set(row);
          if (row) {
            this.form.patchValue(
              {
                ...row,
                vehicleCategoryId: row.vehicleCategory.id,
                description: row.description ?? '',
                startingPrice: row.price?.amount ?? '',
                currencyCode: row.price?.currencyCode ?? 'INR',
                includedCharges: row.includedCharges ?? '',
                excludedCharges: row.excludedCharges ?? '',
                termsAndConditions: row.termsAndConditions ?? '',
                youtubeUrl: row.youtubeUrl ?? '',
                seoTitle: row.seoTitle ?? '',
                seoDescription: row.seoDescription ?? '',
              },
              { emitEvent: false },
            );
            if (row.publishedAt) this.form.controls.slug.disable();
          }
          this.syncPrice();
          this.form.markAsPristine();
        },
        error: (error: unknown) =>
          this.loadError.set(apiErrorMessage(error, 'Could not load the vehicle form.')),
      });
  }

  private syncPrice() {
    const { pricingType, startingPrice, currencyCode } = this.form.controls;
    const onRequest = pricingType.value === CarPricingType.ON_REQUEST;
    if (onRequest) {
      startingPrice.disable();
      currencyCode.disable();
    } else {
      startingPrice.enable();
      currencyCode.enable();
    }
    startingPrice.setValidators(
      this.row()?.status === 'PUBLISHED' && !onRequest
        ? [Validators.required, Validators.pattern(CATALOGUE_PRICE_PATTERN)]
        : Validators.pattern(CATALOGUE_PRICE_PATTERN),
    );
    startingPrice.updateValueAndValidity();
  }

  protected invalid(key: keyof typeof this.form.controls) {
    const field = this.form.controls[key];
    return field.touched && field.invalid;
  }
  protected hasInvalid(fields: readonly (keyof typeof this.form.controls)[]) {
    return fields.some((field) => this.invalid(field));
  }

  protected save() {
    if (this.saving() || this.loading() || this.uploading()) return;
    this.error.set('');
    this.form.markAllAsTouched();
    const { seats, luggageCapacity, startingPrice, currencyCode, ...fields } =
      this.form.getRawValue();
    if (this.form.invalid || seats === null || luggageCapacity === null) {
      this.activeTab.set(tabs.find((tab) => this.hasInvalid(tab.fields))?.id ?? 'basic');
      this.error.set('Review the marked fields before saving.');
      this.document.defaultView?.requestAnimationFrame(() =>
        this.document.querySelector<HTMLElement>('form [formcontrolname].ng-invalid')?.focus(),
      );
      return;
    }
    const row = this.row();
    const gallery = this.galleryChange();
    const price =
      fields.pricingType !== CarPricingType.ON_REQUEST && startingPrice ? startingPrice : null;
    const body: CreateCarRequest = {
      ...fields,
      seats,
      luggageCapacity,
      startingPrice: price,
      currencyCode: price ? currencyCode.toUpperCase() || null : null,
      ...(gallery && { gallery }),
    };
    this.saving.set(true);
    const request = row
      ? this.api.update(row.id, { ...body, expectedUpdatedAt: row.updatedAt })
      : this.api.create(body);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (car) => {
          this.galleryChange.set(null);
          this.form.markAsPristine();
          this.saving.set(false);
          this.notices.show('success', row ? 'Vehicle updated' : 'Vehicle draft created');
          void this.router.navigate(['/cars', car.id], { queryParamsHandling: 'preserve' });
        },
        error: (error: unknown) =>
          this.error.set(apiErrorMessage(error, 'Could not save the vehicle.')),
      });
  }

  private dirty() {
    return this.form.dirty || this.galleryChange() !== null;
  }
  canLeave() {
    return (
      !this.saving() &&
      !this.uploading() &&
      (!this.dirty() ||
        this.document.defaultView?.confirm(
          'Discard unsaved vehicle changes? Uploaded images remain in the media library.',
        ) === true)
    );
  }
  protected beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty() || this.saving() || this.uploading()) event.preventDefault();
  }
}
