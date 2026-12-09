import { inject } from '@angular/core';
import type { Routes } from '@angular/router';
import { BRAND } from '../../core/config/brand';

export const routes: Routes = [
  {
    path: '',
    title: () => `Page not found | ${inject(BRAND).name}`,
    loadComponent: () => import('./pages/not-found').then((module) => module.NotFound),
  },
];
