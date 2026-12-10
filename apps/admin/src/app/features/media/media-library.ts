import { Component, inject } from '@angular/core';
import { AuthService } from '../auth/services/auth.service';
import { PageHeader } from '../../shared/ui/states';
import { MediaBrowser } from './media-browser';
import { MediaUploader } from './media-uploader';

@Component({
  imports: [PageHeader, MediaBrowser, MediaUploader],
  template: `
    <app-page-header title="Media">
      @if (admin()?.role === 'OWNER') {
        <app-media-uploader (uploaded)="browser.retry()" />
      }
    </app-page-header>
    <section class="admin-panel" aria-label="Media library"><app-media-browser #browser /></section>
  `,
})
export class MediaLibrary {
  protected readonly admin = inject(AuthService).admin;
}
