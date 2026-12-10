import { inject } from '@angular/core';
import type { Routes } from '@angular/router';
import { BRAND } from './core/config/brand';
import { navigation } from './core/config/navigation';
import { authGuard, guestGuard } from './core/guards/auth.guards';
import { loadAdminTheme } from './core/config/load-admin-theme';

const placeholder = () =>
  import('./features/placeholder/placeholder').then(({ Placeholder }) => Placeholder);
const adminTitle = (label: string) => () => `${inject(BRAND).name} Admin | ${label}`;

export const routes: Routes = [
  {
    path: 'login',
    title: adminTitle('Sign in'),
    canActivate: [guestGuard],
    resolve: { theme: loadAdminTheme },
    loadComponent: () => import('./features/auth/pages/login').then((module) => module.Login),
  },
  {
    path: '',
    canActivate: [authGuard],
    resolve: { theme: loadAdminTheme },
    canActivateChild: [authGuard],
    loadComponent: () =>
      import('./layouts/admin-layout/admin-layout').then((module) => module.AdminLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      ...navigation.flatMap(({ links }) =>
        links.map(({ path, label, icon }) => ({
          path,
          title: adminTitle(label),
          data: { label, icon },
          ...(path === 'dashboard'
            ? {
                loadChildren: () =>
                  import('./features/dashboard/dashboard.routes').then((module) => module.routes),
              }
            : path === 'destinations'
              ? {
                  loadChildren: () =>
                    import('./features/destinations/destination.routes').then(
                      (module) => module.routes,
                    ),
                }
              : path === 'media'
                ? {
                    loadChildren: () =>
                      import('./features/media/media.routes').then((module) => module.routes),
                  }
                : path === 'packages'
                  ? {
                      loadChildren: () =>
                        import('./features/packages/package.routes').then(
                          (module) => module.routes,
                        ),
                    }
                  : path === 'hotels'
                    ? {
                        loadChildren: () =>
                          import('./features/hotels/hotel.routes').then((module) => module.routes),
                      }
                    : { loadComponent: placeholder }),
        })),
      ),
      {
        path: '**',
        title: adminTitle('Page not found'),
        data: { label: 'Page not found', missing: true },
        loadComponent: placeholder,
      },
    ],
  },
];
