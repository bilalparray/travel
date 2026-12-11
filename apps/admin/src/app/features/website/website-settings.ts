import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import type { GalleryChange, GalleryDetails, HomepageSection, HomepageSectionSetting } from '@tuktuk/shared';
import { finalize } from 'rxjs';
import { ADMIN_API } from '../../core/config/api';
import { AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { GalleryEditor } from '../media/gallery-editor';

interface Settings {
  updatedAt: string;
  heroVisible: boolean;
  sections: HomepageSectionSetting[];
  gallery: GalleryDetails | null;
}

@Component({
  imports: [ReactiveFormsModule, PageHeader, ErrorState, LoadingState, GalleryEditor],
  styleUrl: './website.css',
  template: `
    <app-page-header [title]="isGallery ? 'Homepage gallery' : 'Homepage settings'" />
    @if (loadError()) { <app-error-state [message]="loadError()" [canRetry]="true" (retry)="load()" /> }
    @else if (settings(); as row) {
      @if (isGallery) {
        <section class="site-content-panel">
          <fieldset [disabled]="saving()">
            <app-gallery-editor subject="homepage" [gallery]="row.gallery"
              (changed)="galleryChange.set($event)" (uploading)="uploading.set($event)" />
          </fieldset>
          <div class="site-content-actions">
            <button class="admin-action" type="button" [disabled]="!galleryChange() || saving() || uploading()" (click)="save()">
              {{ saving() ? 'Saving…' : 'Save gallery' }}
            </button>
            <button class="admin-action" type="button" [disabled]="saving() || uploading()" (click)="load()">Reload</button>
          </div>
        </section>
      } @else {
        <form class="site-content-panel" [formGroup]="form" (ngSubmit)="save()">
          <fieldset [disabled]="saving()">
            <label class="flex items-center gap-2"><input type="checkbox" formControlName="heroVisible" /> Show published hero banners</label>
            <ol formArrayName="sections" class="site-content-rows">
              @for (entry of sections.controls; track entry; let index = $index) {
                <li class="site-content-section" [formGroupName]="index">
                  <div class="site-content-actions">
                    <strong>{{ sectionLabel[entry.controls.type.value] }}</strong>
                    <label class="flex items-center gap-2"><input type="checkbox" formControlName="visible"
                      [attr.aria-label]="'Show ' + sectionLabel[entry.controls.type.value]" /> Visible</label>
                  </div>
                  <label class="site-content-field">Section heading <input maxlength="100" formControlName="heading"
                    [placeholder]="sectionLabel[entry.controls.type.value]" /></label>
                  <div class="site-content-actions">
                    <button class="admin-action" type="button" [disabled]="index === 0" (click)="move(index, -1)"
                      [attr.aria-label]="'Move ' + sectionLabel[entry.controls.type.value] + ' up'">Move up</button>
                    <button class="admin-action" type="button" [disabled]="index + 1 === sections.length" (click)="move(index, 1)"
                      [attr.aria-label]="'Move ' + sectionLabel[entry.controls.type.value] + ' down'">Move down</button>
                  </div>
                </li>
              }
            </ol>
            <div class="site-content-actions">
              <button class="admin-action" type="submit" [disabled]="form.invalid || form.pristine">{{ saving() ? 'Saving…' : 'Save homepage settings' }}</button>
              <button class="admin-action" type="button" (click)="load()">Reload</button>
            </div>
          </fieldset>
        </form>
      }
      @if (saveError()) { <p class="mt-3" role="alert">{{ saveError() }}</p> }
    } @else { <app-loading-state label="Loading homepage settings" /> }
  `,
})
export class WebsiteSettings {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly feedback = inject(AdminNotifications);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly api = inject(ADMIN_API) + '/admin/website';
  protected readonly isGallery = inject(ActivatedRoute).snapshot.routeConfig?.path === 'website/gallery';
  protected readonly settings = signal<Settings | null>(null);
  protected readonly galleryChange = signal<GalleryChange | null>(null);
  protected readonly loadError = signal('');
  protected readonly saveError = signal('');
  protected readonly saving = signal(false);
  protected readonly uploading = signal(false);
  protected readonly sectionLabel: Record<HomepageSection, string> = {
    destinations: 'Popular destinations', packages: 'Featured packages', hotels: 'Featured hotels',
    cars: 'Featured vehicles', videos: 'Travel videos', gallery: 'Photo gallery',
    benefits: 'Why choose us', faqs: 'FAQs', contact: 'Contact',
  };
  protected readonly form = this.fb.group({
    heroVisible: true,
    sections: this.fb.array<ReturnType<WebsiteSettings['sectionForm']>>([]),
  });
  protected readonly sections = this.form.controls.sections;

  constructor() { this.load(); }

  private sectionForm(section: HomepageSectionSetting) {
    return this.fb.group({
      type: new FormControl<HomepageSection>(section.type, { nonNullable: true }),
      heading: [section.heading ?? '', Validators.maxLength(100)],
      visible: section.visible,
    });
  }

  private display(row: Settings) {
    this.form.controls.heroVisible.setValue(row.heroVisible);
    this.sections.clear();
    row.sections.forEach(section => this.sections.push(this.sectionForm(section)));
    this.form.markAsPristine();
    this.galleryChange.set(null);
    this.settings.set(row);
  }

  protected load() {
    this.settings.set(null);
    this.loadError.set('');
    this.saveError.set('');
    this.http.get<Settings>(this.api + '/settings').pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: row => this.display(row),
      error: error => this.loadError.set(apiErrorMessage(error)),
    });
  }

  protected move(index: number, offset: number) {
    const entry = this.sections.at(index);
    this.sections.removeAt(index);
    this.sections.insert(index + offset, entry);
    this.sections.markAsDirty();
  }

  protected save() {
    const row = this.settings();
    if (!row || this.saving() || this.uploading()) return;
    const gallery = this.galleryChange();
    if (this.isGallery ? !gallery : this.form.invalid || this.form.pristine) return;
    const body = this.isGallery ? { updatedAt: row.updatedAt, gallery } : { updatedAt: row.updatedAt, ...this.form.getRawValue() };
    this.saving.set(true);
    this.saveError.set('');
    this.http.patch<Settings>(this.api + (this.isGallery ? '/gallery' : '/settings'), body).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.saving.set(false)),
    ).subscribe({
      next: saved => { this.display(saved); this.feedback.show('success', this.isGallery ? 'Gallery saved' : 'Homepage settings saved'); },
      error: error => this.saveError.set(apiErrorMessage(error)),
    });
  }
}
