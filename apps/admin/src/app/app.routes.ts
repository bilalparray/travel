import { inject } from '@angular/core';
import type { Routes } from '@angular/router';
import { AdminBrand } from './core/config/admin-brand';
import { navigation } from './core/config/navigation';
import { authGuard, guestGuard, ownerGuard } from './core/guards/auth.guards';
import { loadAdminTheme } from './core/config/load-admin-theme';

const placeholder = () =>
  import('./features/placeholder/placeholder').then(({ Placeholder }) => Placeholder);
const adminTitle = (label: string) => () => `${inject(AdminBrand).value().name} Admin | ${label}`;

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
                    : path === 'cars'
                      ? {
                          loadChildren: () =>
                            import('./features/cars/car.routes').then((module) => module.routes),
                        }
                      : path === 'bookings'
                        ? { loadChildren: () => import('./features/bookings/booking.routes').then((module) => module.routes) }
                        : path === 'inquiries' || path === 'customers'
                          ? {
                            canActivate: [ownerGuard], canActivateChild: [ownerGuard],
                            loadChildren: () => import('./features/agency/agency.routes').then(module =>
                              path === 'inquiries' ? module.inquiryRoutes : module.customerRoutes),
                          }
                          : path === 'reviews'
                            ? { canActivate: [ownerGuard], loadComponent: () => import('./features/reviews/review-list').then(module => module.ReviewList) }
                          : path === 'settings'
                            ? {
                              canActivate: [ownerGuard],
                              loadComponent: () => import('./features/agency/agency-settings').then(module => module.AgencySettingsPage),
                            }
                            : path.startsWith('website/')
                              ? {
                                canActivate: [ownerGuard],
                                loadComponent: path === 'website/homepage' || path === 'website/gallery'
                                  ? () => import('./features/website/website-settings').then(module => module.WebsiteSettings)
                                  : () => import('./features/website/website-content').then(module => module.WebsiteContent),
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
