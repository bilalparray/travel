import { inject } from '@angular/core';
import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { AdminNotifications } from '../../shared/ui/admin-feedback';
import { AuthService } from '../auth/services/auth.service';
import type { CarForm } from './car-form';

const ownerOnly: CanActivateFn = () => {
  if (inject(AuthService).admin()?.role === 'OWNER') return true;
  inject(AdminNotifications).show('error', 'Permission denied', 'Only owners can edit vehicles.');
  return inject(Router).createUrlTree(['/cars']);
};
const form = {
  canActivate: [ownerOnly],
  canDeactivate: [(component: CarForm) => component.canLeave()],
  loadComponent: () => import('./car-form').then((module) => module.CarForm),
};

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./car-list').then((module) => module.CarList),
  },
  { path: 'new', data: { label: 'Add vehicle' }, ...form },
  { path: ':id/edit', data: { label: 'Edit vehicle' }, ...form },
  {
    path: ':id',
    data: { label: 'Vehicle details' },
    loadComponent: () => import('./car-details').then((module) => module.CarDetailsPage),
  },
];
