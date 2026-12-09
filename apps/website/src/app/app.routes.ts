import type { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./layouts/main-layout/main-layout').then((module) => module.MainLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadChildren: () => import('./features/home/home.routes').then((module) => module.routes),
      },
      {
        path: '**',
        loadChildren: () =>
          import('./features/not-found/not-found.routes').then((module) => module.routes),
      },
    ],
  },
];
