import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  FormControl,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TabsModule } from 'primeng/tabs';
import { finalize } from 'rxjs';
import {
  DESTINATION_SLUG_PATTERN,
  generateDestinationSlug,
  HotelCategory,
  HotelMealPlan,
  LOCAL_TIME_PATTERN,
  type AmenityOption,
  type CreateHotelRequest,
  type GalleryChange,
  type HotelDestination,
  type HotelDetails,
} from '@tuktuk/shared';
import { AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { DestinationPicker } from '../destinations/destination-picker';
import { GalleryEditor } from '../media/gallery-editor';
import { AmenityPicker } from './amenity-picker';
import { hotelLabel } from './hotel-display';
import { HotelService } from './hotel.service';

const groups = {
  basic: ['name', 'slug', 'category', 'starRating', 'description'],
  location: ['address', 'googleMapsUrl', 'checkInTime', 'checkOutTime'],
  amenities: [],
  rooms: [],
  gallery: [],
  policies: ['cancellationPolicy'],
  seo: ['seoTitle', 'seoDescription', 'youtubeUrl'],
} as const;
type Tab = keyof typeof groups;

@Component({
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TabsModule,
    ErrorState,
    LoadingState,
    PageHeader,
    StatusBadge,
    DestinationPicker,
    GalleryEditor,
    AmenityPicker,
  ],
  templateUrl: './hotel-form.html',
  styleUrl: './hotels.css',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class HotelForm {
  private readonly api = inject(HotelService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly notices = inject(AdminNotifications);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');
  protected readonly row = signal<HotelDetails | null>(null);
  protected readonly destination = signal<HotelDestination | null>(null);
  protected readonly amenities = signal<AmenityOption[]>([]);
  protected readonly galleryChange = signal<GalleryChange | null>(null);
  protected readonly tab = signal<string | number>('basic');
  protected readonly changed = signal(false);
  protected readonly loading = signal(!!this.id);
  protected readonly saving = signal(false);
  protected readonly uploading = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal('');
  protected readonly loadError = signal('');
  protected readonly categories = Object.values(HotelCategory);
  protected readonly mealPlans = Object.values(HotelMealPlan);
  protected readonly label = hotelLabel;
  protected readonly form = this.fb.group({
    name: [
      '',
      [
        (control: AbstractControl<string>) => (control.value.trim() ? null : { required: true }),
        Validators.maxLength(180),
      ],
    ],
    slug: [
      '',
      [
        Validators.required,
        Validators.pattern(DESTINATION_SLUG_PATTERN),
        Validators.maxLength(160),
      ],
    ],
    category: this.fb.control<HotelCategory>(HotelCategory.HOTEL),
    starRating: new FormControl<number | null>(null, (control) =>
      control.value === null ||
      (Number.isInteger(control.value) && control.value >= 1 && control.value <= 5)
        ? null
        : { rating: true },
    ),
    description: ['', Validators.maxLength(8000)],
    address: ['', Validators.maxLength(8000)],
    googleMapsUrl: ['', [Validators.pattern(/^https:\/\/\S+$/), Validators.maxLength(2048)]],
    checkInTime: ['', Validators.pattern(LOCAL_TIME_PATTERN)],
    checkOutTime: ['', Validators.pattern(LOCAL_TIME_PATTERN)],
    cancellationPolicy: ['', Validators.maxLength(8000)],
    seoTitle: ['', Validators.maxLength(70)],
    seoDescription: ['', Validators.maxLength(180)],
    youtubeUrl: ['', [Validators.pattern(/^https:\/\/\S+$/), Validators.maxLength(2048)]],
    mealPlans: this.fb.control<HotelMealPlan[]>([]),
    isFeatured: false,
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
      .hotel(this.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (row) => {
          this.row.set(row);
          this.destination.set(row.destination);
          this.amenities.set(row.amenities);
          this.form.patchValue({
            ...row,
            description: row.description ?? '',
            address: row.address ?? '',
            googleMapsUrl: row.googleMapsUrl ?? '',
            checkInTime: row.checkInTime ?? '',
            checkOutTime: row.checkOutTime ?? '',
            cancellationPolicy: row.cancellationPolicy ?? '',
            seoTitle: row.seoTitle ?? '',
            seoDescription: row.seoDescription ?? '',
            youtubeUrl: row.youtubeUrl ?? '',
          });
          if (row.publishedAt) this.form.controls.slug.disable();
          this.form.markAsPristine();
        },
        error: (error: unknown) =>
          this.loadError.set(apiErrorMessage(error, 'Could not load the hotel.')),
      });
  }
  protected invalid(tab: Tab) {
    return (
      this.submitted() &&
      (groups[tab].some((key) => this.form.controls[key].invalid) ||
        (tab === 'location' && !this.destination()))
    );
  }
  protected pick(destination: HotelDestination) {
    this.destination.set(destination);
    this.changed.set(true);
  }
  protected selectAmenities(amenities: AmenityOption[]) {
    this.amenities.set(amenities);
    this.changed.set(true);
  }
  protected toggleMeal(plan: HotelMealPlan) {
    const control = this.form.controls.mealPlans;
    const values = control.value;
    control.setValue(
      values.includes(plan) ? values.filter((value) => value !== plan) : [...values, plan],
    );
    control.markAsDirty();
  }

  protected save() {
    if (this.saving() || this.loading() || this.uploading()) return;
    this.error.set('');
    this.submitted.set(true);
    this.form.markAllAsTouched();
    const firstInvalid = (Object.keys(groups) as Tab[]).find((tab) => this.invalid(tab));
    if (firstInvalid) {
      this.tab.set(firstInvalid);
      this.error.set('Review the marked fields before saving.');
      this.document.defaultView?.requestAnimationFrame(() =>
        this.document
          .querySelector<HTMLElement>('p-tabpanel:not([hidden]) .ng-invalid[formcontrolname]')
          ?.focus(),
      );
      return;
    }
    const destination = this.destination();
    if (!destination) return;
    const { name, slug, ...value } = this.form.getRawValue();
    const row = this.row();
    const gallery = this.galleryChange();
    const draft: CreateHotelRequest = {
      ...value,
      name: name.trim(),
      destinationId: destination.id,
      amenityIds: this.amenities().map(({ id }) => id),
      ...(row?.publishedAt ? {} : { slug }),
      ...(gallery ? { gallery } : {}),
      checkInTime: value.checkInTime || null,
      checkOutTime: value.checkOutTime || null,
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
        next: (hotel) => {
          this.changed.set(false);
          this.galleryChange.set(null);
          this.form.markAsPristine();
          this.saving.set(false);
          this.notices.show('success', row ? 'Hotel updated' : 'Draft hotel created');
          void this.router.navigate(['/hotels', hotel.id], { queryParamsHandling: 'preserve' });
        },
        error: (error: unknown) =>
          this.error.set(apiErrorMessage(error, 'Could not save the hotel.')),
      });
  }

  private dirty() {
    return this.form.dirty || this.changed() || this.galleryChange() !== null;
  }
  canLeave() {
    return (
      !this.saving() &&
      !this.uploading() &&
      (!this.dirty() ||
        this.document.defaultView?.confirm(
          'Discard unsaved hotel changes? Uploaded images remain in the media library.',
        ) === true)
    );
  }
  protected beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty() || this.saving() || this.uploading()) event.preventDefault();
  }
}
