import { inject } from '@angular/core';
import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { AdminNotifications } from '../../shared/ui/admin-feedback';
import { AuthService } from '../auth/services/auth.service';
import type { PackageForm } from './package-form';

const ownerOnly: CanActivateFn = () => {
  if (inject(AuthService).admin()?.role === 'OWNER') return true;
  inject(AdminNotifications).show('error', 'Permission denied', 'Only owners can edit packages.');
  return inject(Router).createUrlTree(['/packages']);
};

const form = {
  canActivate: [ownerOnly],
  canDeactivate: [(component: PackageForm) => component.canLeave()],
  loadComponent: () => import('./package-form').then((module) => module.PackageForm),
};
export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./package-list').then((module) => module.PackageList),
  },
  { path: 'new', data: { label: 'Add package' }, ...form },
  { path: ':id/edit', data: { label: 'Edit package' }, ...form },
  {
    path: ':id',
    data: { label: 'Package details' },
    loadComponent: () => import('./package-details').then((module) => module.PackageDetailsPage),
  },
];
