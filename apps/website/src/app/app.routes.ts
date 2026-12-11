import type { Routes } from '@angular/router';
import { PUBLIC_CATALOGUES } from '@tuktuk/shared';
import {
  information,
  resolveDetail,
  resolveInformation,
  resolveList,
  resolveNotFound,
} from './core/catalogue';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./layouts/main-layout/main-layout').then((module) => module.MainLayout),
    children: [
      { path: 'track-booking', loadComponent: () => import('./features/bookings/booking-tracking').then((m) => m.BookingTracking) },
      ...(['packages', 'hotels', 'cars'] as const).map((kind) => ({
        path: 'book/' + ({ packages: 'package', hotels: 'hotel', cars: 'car' } as const)[kind] + '/:slug',
        data: { kind, booking: true },
        resolve: { view: resolveDetail },
        loadComponent: () => import('./features/bookings/booking-page').then((module) => module.BookingPage),
      })),
      {
        path: '',
        pathMatch: 'full',
        loadChildren: () => import('./features/home/home.routes').then((module) => module.routes),
      },
      ...PUBLIC_CATALOGUES.flatMap((kind): Routes => [
        {
          path: kind,
          data: { kind },
          resolve: { view: resolveList },
          runGuardsAndResolvers: 'paramsOrQueryParamsChange',
          loadComponent: () =>
            import('./features/catalogue/catalogue-list').then((module) => module.CatalogueList),
        },
        {
          path: kind + '/:slug',
          data: { kind },
          resolve: { view: resolveDetail },
          loadComponent: () =>
            import('./features/catalogue/catalogue-detail').then(
              (module) => module.CatalogueDetail,
            ),
        },
      ]),
      ...Object.keys(information).map((key) => ({
        path: key,
        data: { key },
        resolve: { view: resolveInformation },
        loadComponent: () =>
          import('./features/information/information').then((module) => module.InformationPage),
      })),
      {
        path: '**',
        resolve: { view: resolveNotFound },
        loadChildren: () =>
          import('./features/not-found/not-found.routes').then((module) => module.routes),
      },
    ],
  },
];
