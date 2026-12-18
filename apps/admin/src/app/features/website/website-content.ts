import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { homepageCtaPath, homepageYoutubeVideo, type BenefitIcon, type MediaAssetDetails, type PublicationStatus } from '@tuktuk/shared';
import { DialogModule } from 'primeng/dialog';
import { PaginatorModule, type PaginatorState } from 'primeng/paginator';
import { finalize } from 'rxjs';
import { ADMIN_API } from '../../core/config/api';
import { AdminConfirmation, AdminNotifications, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { MediaBrowser } from '../media/media-browser';
import { MediaUploader } from '../media/media-uploader';

type Kind = 'banners' | 'videos' | 'benefits' | 'faqs';
interface ContentRow {
  id: string;
  updatedAt: string;
  status: PublicationStatus;
  position: number;
  title?: string;
  description?: string;
  subtitle?: string;
  ctaLabel?: string;
  ctaPath?: string;
  mediaAssetId?: string | null;
  mediaAsset?: { url: string } | null;
  youtubeId?: string;
  isShort?: boolean;
  icon?: BenefitIcon;
  question?: string;
  answer?: string;
}
interface ContentPage { items: ContentRow[]; total: number; pageSize: number; page: number }
const labels: Record<Kind, string> = { banners: 'Hero banners', videos: 'Travel videos', benefits: 'Agency benefits', faqs: 'FAQs' };

@Component({
  imports: [ReactiveFormsModule, PageHeader, EmptyState, ErrorState, LoadingState, StatusBadge, DialogModule,
    PaginatorModule, MediaBrowser, MediaUploader],
  templateUrl: './website-content.html',
  styleUrl: './website.css',
})
export class WebsiteContent {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly feedback = inject(AdminNotifications);
  private readonly confirmations = inject(AdminConfirmation);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly api = inject(ADMIN_API) + '/admin/website/content';
  protected readonly kind = inject(ActivatedRoute).snapshot.routeConfig!.path!.split('/')[1] as Kind;
  protected readonly title = labels[this.kind];
  protected readonly rows = signal<ContentPage | null>(null);
  protected readonly editing = signal<{ record: ContentRow | null } | null>(null);
  protected readonly loadError = signal('');
  protected readonly saveError = signal('');
  protected readonly saving = signal(false);
  protected readonly picking = signal(false);
  protected readonly uploading = signal(false);
  protected readonly asset = signal<{ id: string; url: string } | null>(null);
  protected readonly player = signal<SafeResourceUrl | null>(null);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    title: '', subtitle: '', description: '', question: '', answer: '', status: 'DRAFT', position: 0,
    ctaLabel: '', ctaPath: '', youtubeUrl: '', format: '', icon: 'compass',
  });

  constructor() { this.load(); }

  protected load(page = 1) {
    this.rows.set(null);
    this.loadError.set('');
    this.http.get<ContentPage>(this.api + '/' + this.kind, { params: { page } }).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: rows => this.rows.set(rows),
      error: error => this.loadError.set(apiErrorMessage(error)),
    });
  }

  protected paginate(event: PaginatorState) { this.load((event.page ?? 0) + 1); }

  protected edit(record: ContentRow | null) {
    this.editing.set({ record });
    this.saveError.set('');
    this.player.set(null);
    this.asset.set(record?.mediaAssetId && record.mediaAsset ? { id: record.mediaAssetId, url: record.mediaAsset.url } : null);
    this.form.reset({
      title: record?.title ?? '', subtitle: record?.subtitle ?? '', description: record?.description ?? '',
      question: record?.question ?? '', answer: record?.answer ?? '', status: record?.status ?? 'DRAFT',
      position: record?.position ?? 0, ctaLabel: record?.ctaLabel ?? '', ctaPath: record?.ctaPath ?? '',
      youtubeUrl: record?.youtubeId ? 'https://www.youtube.com/' +
        (record.isShort ? 'shorts/' : 'watch?v=') + record.youtubeId : '',
      format: record ? (record.isShort ? 'SHORT' : 'LANDSCAPE') : '',
      icon: record?.icon ?? 'compass',
    });
  }

  protected pick(asset: MediaAssetDetails) { this.asset.set(asset); this.picking.set(false); }

  protected previewVideo() {
    const match = homepageYoutubeVideo(this.form.controls.youtubeUrl.value);
    this.player.set(match ? this.sanitizer.bypassSecurityTrustResourceUrl('https://www.youtube-nocookie.com/embed/' + match.youtubeId) : null);
    this.saveError.set(match ? '' : 'Enter a valid HTTPS YouTube video link.');
  }

  protected confirmSave(trigger: HTMLElement) {
    if (this.form.controls.status.value === 'ARCHIVED') {
      this.confirmations.confirm(trigger, 'Archive website content', 'Archive this record? Archived content is read-only.',
        'Archive', () => this.save());
      return;
    }
    this.save();
  }

  private save() {
    const editor = this.editing();
    if (!editor || this.saving() || this.uploading() || editor.record?.status === 'ARCHIVED') return;
    const value = this.form.getRawValue();
    const settings = { kind: this.kind, position: value.position, status: value.status, updatedAt: editor.record?.updatedAt };
    let body: object;
    switch (this.kind) {
      case 'banners': {
        const path = value.ctaPath.trim();
        const mediaAssetId = this.asset()?.id;
        if (!mediaAssetId || !value.title.trim() || Boolean(path) !== Boolean(value.ctaLabel.trim()) || (path && !homepageCtaPath(path))) {
          this.saveError.set('Enter a title and select an image. Include a label and a supported internal path for the optional button.');
          return;
        }
        body = { ...settings, title: value.title, subtitle: value.subtitle, ctaLabel: value.ctaLabel, ctaPath: path, mediaAssetId };
        break;
      }
      case 'videos':
        body = { ...settings, title: value.title, description: value.description, youtubeUrl: value.youtubeUrl,
          isShort: value.format ? value.format === 'SHORT' : undefined };
        break;
      case 'benefits':
        body = { ...settings, title: value.title, description: value.description, icon: value.icon };
        break;
      case 'faqs':
        body = { ...settings, question: value.question, answer: value.answer };
        break;
    }
    this.saving.set(true);
    this.saveError.set('');
    const request = editor.record ? this.http.patch(this.api + '/' + editor.record.id, body) : this.http.post(this.api, body);
    request.pipe(takeUntilDestroyed(this.destroy), finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.feedback.show('success', 'Website content saved'); this.editing.set(null); this.load(this.rows()?.page ?? 1); },
      error: error => this.saveError.set(apiErrorMessage(error)),
    });
  }
}
