import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { signal } from '@angular/core';
import type { PublicSettings } from '@tuktuk/shared';
import { catchError, map, of, switchMap } from 'rxjs';
import { ADMIN_API } from './api';
import { BRAND } from './brand';

@Injectable({ providedIn: 'root' })
export class AdminBrand {
  private readonly http = inject(HttpClient);
  private readonly endpoint = inject(ADMIN_API) + '/public/settings';
  private readonly fallback = inject(BRAND);
  private readonly revision = signal(0);
  readonly value = toSignal(toObservable(this.revision).pipe(
    switchMap(() => this.http.get<PublicSettings>(this.endpoint, { timeout: 5500 }).pipe(
      map(settings => ({ name: settings.name, logoUrl: settings.logo?.url ?? settings.logoUrl })),
      catchError(() => of(this.fallback)),
    )),
  ), { initialValue: this.fallback });

  refresh() { this.revision.update(value => value + 1); }
}
