import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  ReactiveFormsModule,
  type AbstractControl,
  type ValidatorFn,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  DESTINATION_SLUG_PATTERN,
  generateDestinationSlug,
  type CreateDestinationRequest,
  type DestinationGalleryInput,
  type GalleryDetails,
} from '@tuktuk/shared';
import { finalize, of, startWith, Subject, switchMap, tap, catchError, map } from 'rxjs';
import { AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { DestinationService } from './destination.service';
import { GalleryEditor } from '../media/gallery-editor';

function validateText(max: number, pattern?: RegExp): ValidatorFn {
  return (control: AbstractControl<string>) => {
    const value = control.value.trim();
    if (value.length > max || value.includes('\0')) return { invalidText: true };
    return pattern && !pattern.test(value) ? { invalidText: true } : null;
  };
}

@Component({
  imports: [ReactiveFormsModule, RouterLink, ErrorState, LoadingState, PageHeader, GalleryEditor],
  templateUrl: './destination-form.html',
  styleUrl: './destinations.css',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class DestinationForm {
  private readonly api = inject(DestinationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly notifications = inject(AdminNotifications);
  private readonly destroyRef = inject(DestroyRef);
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  protected readonly id = this.route.snapshot.paramMap.get('id');
  protected readonly saving = signal(false);
  protected readonly loading = signal(!!this.id);
  protected readonly loadError = signal('');
  protected readonly saveError = signal('');
  protected readonly slugLocked = signal(false);
  protected readonly gallery = signal<GalleryDetails | null>(null);
  protected readonly galleryChange = signal<DestinationGalleryInput | null>(null);
  protected readonly uploading = signal(false);
  protected readonly reload = new Subject<void>();
  protected readonly form = this.formBuilder.group({
    name: ['', validateText(180, /\S/)],
    slug: ['', validateText(160, DESTINATION_SLUG_PATTERN)],
    countryCode: ['', validateText(2, /^[a-zA-Z]{2}$/)],
    region: ['', validateText(120)],
    description: ['', validateText(8000)],
  });

  constructor() {
    const id = this.id;
    if (id) {
      this.reload
        .pipe(
          startWith(undefined),
          switchMap(() => {
            this.loading.set(true);
            this.loadError.set('');
            return this.api.get(id).pipe(
              switchMap((row) =>
                (row.galleryId ? this.api.gallery(id) : of(null)).pipe(
                  map((gallery) => ({ row, gallery })),
                ),
              ),
              tap(({ row, gallery }) => {
                this.gallery.set(gallery);
                this.galleryChange.set(null);
                this.form.reset({
                  name: row.name,
                  slug: row.slug,
                  countryCode: row.countryCode,
                  region: row.region ?? '',
                  description: row.description ?? '',
                });
                this.slugLocked.set(row.publishedAt !== null);
                if (this.slugLocked()) this.form.controls.slug.disable();
              }),
              map(() => undefined),
              catchError((error: unknown) => {
                this.loadError.set(apiErrorMessage(error, 'Could not load this destination.'));
                return of(undefined);
              }),
              finalize(() => this.loading.set(false)),
            );
          }),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe();
    } else {
      this.form.controls.name.valueChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((name) => {
          if (!this.form.controls.slug.dirty)
            this.form.controls.slug.setValue(generateDestinationSlug(name));
        });
    }
  }

  protected invalid(key: keyof typeof this.form.controls) {
    const control = this.form.controls[key];
    return control.touched && control.invalid;
  }

  protected save() {
    if (this.saving() || this.loading() || this.uploading()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const body: CreateDestinationRequest = {
      name: value.name.trim(),
      countryCode: value.countryCode.trim().toUpperCase(),
      region: value.region.trim() || null,
      description: value.description.trim() || null,
      ...(this.slugLocked() ? {} : { slug: value.slug.trim() }),
      ...(this.galleryChange() ? { gallery: this.galleryChange()! } : {}),
    };
    this.saveError.set('');
    this.saving.set(true);
    const request = this.id ? this.api.update(this.id, body) : this.api.create(body);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (row) => {
          this.form.markAsPristine();
          this.galleryChange.set(null);
          this.saving.set(false);
          this.notifications.show(
            'success',
            this.id ? 'Destination updated' : 'Destination created',
          );
          void this.router.navigate(['/destinations', row.id], { queryParamsHandling: 'preserve' });
        },
        error: (error: unknown) =>
          this.saveError.set(apiErrorMessage(error, 'Could not save this destination.')),
      });
  }

  canLeave() {
    return (
      !this.saving() &&
      !this.uploading() &&
      ((!this.form.dirty && !this.galleryChange()) ||
        window.confirm(
          'Discard unsaved destination changes? Uploaded images remain in the media library.',
        ))
    );
  }

  protected beforeUnload(event: BeforeUnloadEvent) {
    if (this.form.dirty || this.galleryChange() || this.saving() || this.uploading()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}
