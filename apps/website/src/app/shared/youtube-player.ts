import { Component, computed, inject, input, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';

@Component({
  selector: 'app-youtube-player',
  template: `
    @if (id(); as video) {
      <div class="video-frame" [class.vertical]="short()">
        @if (player(); as url) {
          <iframe [src]="url" [title]="title() + ' video'" referrerpolicy="strict-origin-when-cross-origin"
            allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
        } @else {
          <button type="button" [attr.aria-label]="'Load YouTube video: ' + title()" (click)="play(video)">
            @if (thumbnails() && failed() !== video) {
              <img [src]="'https://i.ytimg.com/vi/' + video + '/hqdefault.jpg'" alt="" loading="lazy" decoding="async"
                (error)="failed.set(video)" />
            }
            <span><span aria-hidden="true">▶</span> Load YouTube video</span>
          </button>
        }
      </div>
      <a class="text-link mt-2 inline-block text-sm" [href]="'https://www.youtube.com/watch?v=' + video"
        target="_blank" rel="noopener noreferrer">Watch on YouTube</a>
    }
  `,
  styles: `
    .video-frame { aspect-ratio: 16 / 9; overflow: hidden; border-radius: .9rem; background: var(--deep-teal); }
    .video-frame.vertical { aspect-ratio: 9 / 16; max-height: 26rem; max-width: 15rem; margin-inline: auto; }
    iframe, button { width: 100%; height: 100%; border: 0; }
    button { position: relative; display: grid; place-items: center; color: white; cursor: pointer; }
    button:focus-visible { outline: 3px solid var(--gold); outline-offset: -5px; }
    img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    button > span { position: relative; padding: .7rem .9rem; border-radius: .55rem; background: #0b2625; font-weight: 650; font-size: .85rem; }
  `,
})
export class YoutubePlayer {
  readonly youtubeId = input.required<string>();
  readonly title = input.required<string>();
  readonly short = input(false);
  readonly thumbnails = input(true);
  protected readonly failed = signal<string | null>(null);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly requested = signal<string | null>(null);
  protected readonly id = computed(() => /^[A-Za-z0-9_-]{11}$/.test(this.youtubeId()) ? this.youtubeId() : null);
  protected readonly player = computed(() => {
    const id = this.id();
    return id && id === this.requested()
      ? this.sanitizer.bypassSecurityTrustResourceUrl('https://www.youtube-nocookie.com/embed/' + id)
      : null;
  });

  protected play(id: string) { this.requested.set(id); }
}
