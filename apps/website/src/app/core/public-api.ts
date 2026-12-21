import { isPlatformServer } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  inject,
  Injectable,
  makeStateKey,
  PLATFORM_ID,
  REQUEST_CONTEXT,
  TransferState,
} from '@angular/core';
import {
  BRAND_CONFIG,
  type InquiryRequest,
  type PublicCatalogue,
  type PublicDetails,
  type PublicHome,
  type PublicPage,
  type PublicSettings,
  type ReviewInput, type PublicReview, type ReviewPage,
} from '@tuktuk/shared';
import { catchError, map, of, shareReplay, tap } from 'rxjs';

export interface SiteRuntime {
  serverApi: string;
  browserApi: string;
  canonicalOrigin: string | null;
  indexing: boolean;
}
const defaults: SiteRuntime = {
  serverApi: 'http://127.0.0.1:3000/api/v1/public',
  browserApi: '/api/v1/public',
  canonicalOrigin: null,
  indexing: false,
};
const runtimeKey = makeStateKey<Omit<SiteRuntime, 'serverApi'>>('site-runtime');

export type PublicRead<T> = { data: T; status: 200 } | { data: null; status: 400 | 404 | 503 };

@Injectable({ providedIn: 'root' })
export class PublicApi {
  private readonly http = inject(HttpClient);
  private readonly transfer = inject(TransferState);
  private readonly server = isPlatformServer(inject(PLATFORM_ID));
  readonly runtime: SiteRuntime = {
    ...defaults,
    ...(this.server
      ? (inject(REQUEST_CONTEXT, { optional: true }) as Partial<SiteRuntime> | null)
      : this.transfer.get(runtimeKey, defaults)),
  };
  private readonly base = this.server ? this.runtime.serverApi : this.runtime.browserApi;

  constructor() {
    if (this.server) {
      const { browserApi, canonicalOrigin, indexing } = this.runtime;
      this.transfer.set(runtimeKey, { browserApi, canonicalOrigin, indexing });
    }
  }

  private read<T>(path: string, params: Record<string, string> = {}) {
    const key = makeStateKey<PublicRead<T>>('public:' + path + '?' + JSON.stringify(params));
    if (!this.server && this.transfer.hasKey(key)) {
      const cached = this.transfer.get(key, { data: null, status: 503 });
      this.transfer.remove(key);
      return of(cached);
    }
    return this.http.get<T>(this.base + path, { params, timeout: 5500, transferCache: false }).pipe(
      map((data): PublicRead<T> => ({ data, status: 200 })),
      catchError((error: unknown) =>
        of<PublicRead<T>>({
          data: null,
          status:
            error instanceof HttpErrorResponse && (error.status === 400 || error.status === 404)
              ? error.status
              : 503,
        }),
      ),
      tap((result) => {
        if (this.server) this.transfer.set(key, result);
      }),
    );
  }

  readonly settings = this.read<PublicSettings>('/settings').pipe(
    map(
      ({ data }): PublicSettings =>
        data ?? {
          name: BRAND_CONFIG.name,
          fullName: BRAND_CONFIG.fullName,
          tagline: BRAND_CONFIG.tagline,
          logo: null,
          logoUrl: null,
          faviconUrl: null,
          email: null,
          phone: null,
          whatsapp: null,
          address: null,
          currency: 'INR',
          timezone: 'Asia/Kolkata',
          socialLinks: { facebook: null, instagram: null, youtube: null },
        },
    ),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  home() {
    return this.read<PublicHome>('/home');
  }
  reviews(page: string) {
    return this.read<ReviewPage<PublicReview>>('/reviews', { page });
  }
  submitReview(input: ReviewInput, key: string) {
    return this.http.post<{ received: true }>(this.base + '/reviews', input, {
      headers: { 'Idempotency-Key': key }, timeout: 30000,
    });
  }
  sendInquiry(body: InquiryRequest, key: string) {
    return this.http.post<{ received: true }>(this.base + '/inquiries', body, {
      headers: { 'Idempotency-Key': key }, timeout: 30000,
    });
  }
  list(kind: PublicCatalogue, params: Record<string, string>) {
    return this.read<PublicPage>('/' + kind, params);
  }
  details(kind: PublicCatalogue, slug: string) {
    return this.read<PublicDetails>('/' + kind + '/' + encodeURIComponent(slug));
  }
}
