import { inject } from '@angular/core';
import type { Routes } from '@angular/router';
import { BRAND } from '../../core/config/brand';

export const routes: Routes = [
  {
    path: '',
    title: () => inject(BRAND).fullName,
    loadComponent: () => import('./pages/home').then((module) => module.Home),
  },
];
