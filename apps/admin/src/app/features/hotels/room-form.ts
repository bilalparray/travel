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
import { finalize } from 'rxjs';
import {
  DESTINATION_SLUG_PATTERN,
  generateDestinationSlug,
  CATALOGUE_PRICE_PATTERN,
  type CreateRoomCategoryRequest,
  type GalleryChange,
  type RoomCategoryDetails,
} from '@tuktuk/shared';
import { AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { GalleryEditor } from '../media/gallery-editor';
import { HotelService } from './hotel.service';

@Component({
  imports: [ReactiveFormsModule, RouterLink, ErrorState, LoadingState, PageHeader, GalleryEditor],
  styleUrl: './hotels.css',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
  template: `
    <app-page-header [title]="id ? 'Edit room category' : 'Add room category'" />
    @if (loading()) {
      <app-loading-state label="Loading room category" />
    } @else if (loadError()) {
      <app-error-state [message]="loadError()" [canRetry]="true" (retry)="load()" />
    } @else {
      <form class="admin-panel hotel-panel" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <fieldset class="hotel-fields" [disabled]="saving()">
          <label
            >Room category name (required)
            <input
              formControlName="name"
              maxlength="180"
              required
              [attr.aria-invalid]="invalid('name')"
            />
            @if (invalid('name')) {
              <small class="hotel-error">Enter a room category name.</small>
            }
          </label>
          <label
            >Slug (required)
            <input
              formControlName="slug"
              maxlength="160"
              required
              [attr.aria-invalid]="invalid('slug')"
            />
            @if (invalid('slug')) {
              <small class="hotel-error">Use lowercase letters, numbers and hyphens.</small>
            }
            @if (row()?.publishedAt) {
              <small>The slug is fixed after first publication.</small>
            }
          </label>
          <label
            >Maximum guests per room (required)
            <input
              formControlName="maxGuests"
              type="number"
              min="1"
              max="32767"
              step="1"
              required
              [attr.aria-invalid]="invalid('maxGuests')"
            />
            @if (invalid('maxGuests')) {
              <small class="hotel-error">Enter a whole number between 1 and 32,767.</small>
            }
          </label>
          <label
            >Nightly price per room
            <input
              formControlName="nightlyPrice"
              inputmode="decimal"
              maxlength="15"
              [attr.aria-invalid]="invalid('nightlyPrice')"
            />
            @if (invalid('nightlyPrice')) {
              <small class="hotel-error"
                >Enter a non-negative price with up to two decimal places.</small
              >
            }
          </label>
          <label
            >Currency
            <input
              formControlName="currencyCode"
              maxlength="3"
              placeholder="INR"
              [attr.aria-invalid]="invalid('currencyCode')"
            />
            @if (invalid('currencyCode')) {
              <small class="hotel-error">Enter a three-letter currency code.</small>
            }
          </label>
          <label class="hotel-wide"
            >Description
            <textarea formControlName="description" maxlength="8000" rows="4"></textarea>
          </label>
          <div class="hotel-wide">
            <app-gallery-editor
              subject="room category"
              [gallery]="row()?.gallery ?? null"
              (changed)="galleryChange.set($event)"
              (uploading)="uploading.set($event)"
            />
          </div>
        </fieldset>
        @if (error()) {
          <p role="alert">{{ error() }}</p>
        }
        <div class="hotel-actions">
          <button type="submit" class="admin-action" [disabled]="saving() || uploading()">
            {{ saving() ? 'Saving…' : id ? 'Save room category' : 'Save room draft' }}
          </button>
          <a class="admin-action" [routerLink]="['/hotels', hotelId]" queryParamsHandling="preserve"
            >Cancel</a
          >
        </div>
      </form>
    }
  `,
})
export class RoomForm {
  private readonly api = inject(HotelService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly notices = inject(AdminNotifications);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly hotelId = this.route.snapshot.paramMap.get('id') ?? '';
  protected readonly id = this.route.snapshot.paramMap.get('roomId');
  protected readonly row = signal<RoomCategoryDetails | null>(null);
  protected readonly galleryChange = signal<GalleryChange | null>(null);
  protected readonly loading = signal(!!this.id);
  protected readonly saving = signal(false);
  protected readonly uploading = signal(false);
  protected readonly error = signal('');
  protected readonly loadError = signal('');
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
    maxGuests: new FormControl<number | null>(null, (control) =>
      Number.isInteger(control.value) && control.value >= 1 && control.value <= 32767
        ? null
        : { guests: true },
    ),
    nightlyPrice: ['', Validators.pattern(CATALOGUE_PRICE_PATTERN)],
    currencyCode: ['INR', Validators.pattern(/^[A-Za-z]{3}$/)],
    description: ['', Validators.maxLength(8000)],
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
      .room(this.hotelId, this.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (row) => {
          this.row.set(row);
          this.form.patchValue({
            ...row,
            description: row.description ?? '',
            nightlyPrice: row.nightlyPrice?.amount ?? '',
            currencyCode: row.nightlyPrice?.currencyCode ?? 'INR',
          });
          if (row.publishedAt) this.form.controls.slug.disable();
          this.form.markAsPristine();
        },
        error: (error: unknown) =>
          this.loadError.set(apiErrorMessage(error, 'Could not load the room category.')),
      });
  }
  protected invalid(key: keyof typeof this.form.controls) {
    const field = this.form.controls[key];
    return field.touched && field.invalid;
  }
  protected save() {
    if (this.saving() || this.loading() || this.uploading()) return;
    this.error.set('');
    this.form.markAllAsTouched();
    const { name, slug, maxGuests, nightlyPrice, currencyCode, description } =
      this.form.getRawValue();
    if (this.form.invalid || maxGuests === null) {
      this.error.set('Review the marked fields before saving.');
      this.document.defaultView?.requestAnimationFrame(() =>
        this.document.querySelector<HTMLElement>('form [formcontrolname].ng-invalid')?.focus(),
      );
      return;
    }
    const row = this.row();
    const gallery = this.galleryChange();
    const body: CreateRoomCategoryRequest = {
      name: name.trim(),
      maxGuests,
      description,
      nightlyPrice: nightlyPrice || null,
      currencyCode: nightlyPrice ? currencyCode.toUpperCase() || null : null,
      ...(row?.publishedAt ? {} : { slug }),
      ...(gallery ? { gallery } : {}),
    };
    this.saving.set(true);
    const request = row
      ? this.api.updateRoom(this.hotelId, row.id, { ...body, expectedUpdatedAt: row.updatedAt })
      : this.api.createRoom(this.hotelId, body);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.galleryChange.set(null);
          this.form.markAsPristine();
          this.saving.set(false);
          this.notices.show('success', row ? 'Room category updated' : 'Room draft created');
          void this.router.navigate(['/hotels', this.hotelId], { queryParamsHandling: 'preserve' });
        },
        error: (error: unknown) =>
          this.error.set(apiErrorMessage(error, 'Could not save the room category.')),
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
          'Discard unsaved room changes? Uploaded images remain in the media library.',
        ) === true)
    );
  }
  protected beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty() || this.saving() || this.uploading()) event.preventDefault();
  }
}
