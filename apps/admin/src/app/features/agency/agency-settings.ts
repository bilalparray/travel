import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { AgencyEditableFields, AgencySettings, MediaAssetDetails } from '@tuktuk/shared';
import { normalizeCustomerPhone } from '@tuktuk/shared';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { finalize } from 'rxjs';
import { ADMIN_API } from '../../core/config/api';
import { AdminBrand } from '../../core/config/admin-brand';
import { apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { MediaBrowser } from '../media/media-browser';
import { MediaUploader } from '../media/media-uploader';

type SettingsImage = 'logo' | 'footer' | 'planning';

@Component({
  imports: [ReactiveFormsModule, DialogModule, ErrorState, LoadingState, PageHeader, MediaBrowser, MediaUploader],
  templateUrl: './agency-settings.html',
  styleUrl: './agency.css',
})
export class AgencySettingsPage {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly toast = inject(MessageService);
  private readonly brand = inject(AdminBrand);
  private readonly endpoint = inject(ADMIN_API) + '/admin/settings';
  protected readonly settings = signal<AgencySettings | null>(null);
  protected readonly loadError = signal('');
  protected readonly saveError = signal('');
  protected readonly saving = signal(false);
  protected readonly preview = signal<string | null>(null);
  protected readonly logoChange = signal<{ id: string | null } | null>(null);
  protected readonly otherImages = signal<Partial<Record<'footer' | 'planning', { id: string | null; url: string | null }>>>({});
  protected readonly imageTarget = signal<SettingsImage>('logo');
  protected readonly contentImageTargets = ['footer', 'planning'] as const;
  protected readonly picking = signal(false);
  protected readonly uploading = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', Validators.maxLength(120)], fullName: ['', Validators.maxLength(200)],
    tagline: ['', Validators.maxLength(250)], address: ['', Validators.maxLength(2000)],
    description: ['', Validators.maxLength(2000)], about: ['', Validators.maxLength(12000)],
    privacyPolicy: ['', Validators.maxLength(30000)], termsAndConditions: ['', Validators.maxLength(30000)],
    businessHours: ['', Validators.maxLength(500)], footerHeading: ['', Validators.maxLength(160)],
    footerMessage: ['', Validators.maxLength(500)], contactMessage: ['', Validators.maxLength(1000)],
    phone: '', whatsapp: '', email: ['', [Validators.email, Validators.maxLength(254)]],
    websiteUrl: '', facebookUrl: '', instagramUrl: '', youtubeUrl: '',
  });

  constructor() { this.load(); }

  protected load() {
    this.loadError.set('');
    this.saveError.set('');
    this.settings.set(null);
    this.http.get<AgencySettings>(this.endpoint).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: row => this.setSettings(row),
      error: error => this.loadError.set(apiErrorMessage(error)),
    });
  }

  private setSettings(row: AgencySettings) {
    this.settings.set(row);
    this.form.reset({
      name: row.name ?? '', fullName: row.fullName ?? '', tagline: row.tagline ?? '', address: row.address ?? '',
      phone: row.phone ?? '', whatsapp: row.whatsapp ?? '', email: row.email ?? '', websiteUrl: row.websiteUrl ?? '',
      facebookUrl: row.facebookUrl ?? '', instagramUrl: row.instagramUrl ?? '', youtubeUrl: row.youtubeUrl ?? '',
      description: row.description ?? '', about: row.about ?? '', privacyPolicy: row.privacyPolicy ?? '',
      termsAndConditions: row.termsAndConditions ?? '', businessHours: row.businessHours ?? '',
      footerHeading: row.footerHeading ?? '', footerMessage: row.footerMessage ?? '', contactMessage: row.contactMessage ?? '',
    });
    this.logoChange.set(null);
    this.otherImages.set({});
    this.preview.set(row.logoMedia?.url ?? row.logoUrl);
  }

  protected select(asset: MediaAssetDetails | null) {
    const target = this.imageTarget();
    if (target === 'logo') {
      this.logoChange.set({ id: asset?.id ?? null });
      this.preview.set(asset?.url ?? null);
    } else {
      this.otherImages.update(images => ({ ...images, [target]: { id: asset?.id ?? null, url: asset?.url ?? null } }));
    }
    this.picking.set(false);
  }

  protected pickImage(target: SettingsImage) {
    this.imageTarget.set(target);
    this.picking.set(true);
  }

  protected removeImage(target: SettingsImage) {
    this.imageTarget.set(target);
    this.select(null);
  }

  protected imagePreview(target: 'footer' | 'planning') {
    const change = this.otherImages()[target];
    if (change) return change.url;
    return this.settings()?.[target === 'footer' ? 'footerMedia' : 'planningMedia']?.url ?? null;
  }

  protected normalizePhone(field: 'phone' | 'whatsapp') {
    const control = this.form.controls[field];
    const normalized = normalizeCustomerPhone(control.value);
    if (normalized && normalized !== control.value) {
      control.setValue(normalized);
      control.markAsDirty();
    }
  }

  protected save() {
    const row = this.settings();
    if (!row || this.saving() || this.uploading()) return;
    this.normalizePhone('phone');
    this.normalizePhone('whatsapp');
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const change: Partial<AgencyEditableFields> = {};
    for (const key of Object.keys(this.form.controls) as (keyof typeof this.form.controls)[]) {
      const control = this.form.controls[key];
      if (control.dirty) change[key] = control.value.trim();
    }
    const logo = this.logoChange();
    if (logo) change.logoMediaId = logo.id;
    const images = this.otherImages();
    if (images.footer) change.footerMediaId = images.footer.id;
    if (images.planning) change.planningMediaId = images.planning.id;
    if (!Object.keys(change).length) return;
    this.saving.set(true);
    this.saveError.set('');
    this.http.patch<AgencySettings>(this.endpoint, { ...change, updatedAt: row.updatedAt }).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.saving.set(false)),
    ).subscribe({
      next: saved => {
        this.setSettings(saved);
        this.brand.refresh();
        this.toast.add({ severity: 'success', summary: 'Agency settings saved' });
      },
      error: error => this.saveError.set(apiErrorMessage(error)),
    });
  }
}
