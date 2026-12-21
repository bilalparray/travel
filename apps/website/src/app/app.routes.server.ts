import { RenderMode, type ServerRoute } from '@angular/ssr';
import { PUBLIC_CATALOGUES } from '@tuktuk/shared';

export const serverRoutes: ServerRoute[] = [
  { path: '', renderMode: RenderMode.Server },
  { path: 'reviews', renderMode: RenderMode.Server },
  { path: 'track-booking', renderMode: RenderMode.Server,
    headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' } },
  ...['package', 'hotel', 'car'].map((service): ServerRoute => ({
    path: 'book/' + service + '/:slug', renderMode: RenderMode.Server,
    headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  })),
  ...PUBLIC_CATALOGUES.flatMap((path): ServerRoute[] => [
    { path, renderMode: RenderMode.Server },
    { path: path + '/:slug', renderMode: RenderMode.Server },
  ]),
  ...['about', 'contact', 'privacy-policy', 'terms-and-conditions'].map((path): ServerRoute => ({
    path,
    renderMode: RenderMode.Server,
  })),
  { path: '**', renderMode: RenderMode.Server, status: 404 },
];
