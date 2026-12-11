import type { Routes } from '@angular/router';
import { resolveHome } from '../../core/catalogue';

export const routes: Routes = [
  {
    path: '',
    resolve: { view: resolveHome },
    loadComponent: () => import('./pages/home').then((module) => module.Home),
  },
];
