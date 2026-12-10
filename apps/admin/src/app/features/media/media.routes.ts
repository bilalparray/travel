import type { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./media-library').then((module) => module.MediaLibrary),
  },
  {
    path: ':id',
    data: { label: 'Image details' },
    loadComponent: () => import('./media-details').then((module) => module.MediaDetailsPage),
  },
];
