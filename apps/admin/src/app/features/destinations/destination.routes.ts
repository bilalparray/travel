import { inject } from '@angular/core';
import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { AuthService } from '../auth/services/auth.service';
import { AdminNotifications } from '../../shared/ui/admin-feedback';
import type { DestinationForm } from './destination-form';

const ownerGuard: CanActivateFn = () => {
  if (inject(AuthService).admin()?.role === 'OWNER') return true;
  inject(AdminNotifications).show(
    'error',
    'Permission denied',
    'Only owners can edit destinations.',
  );
  return inject(Router).createUrlTree(['/destinations']);
};

const formRoute = {
  canActivate: [ownerGuard],
  canDeactivate: [(form: DestinationForm) => form.canLeave()],
  loadComponent: () => import('./destination-form').then((module) => module.DestinationForm),
};

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./destination-list').then((module) => module.DestinationList),
  },
  { path: 'new', data: { label: 'Add destination' }, ...formRoute },
  { path: ':id/edit', data: { label: 'Edit destination' }, ...formRoute },
  {
    path: ':id',
    data: { label: 'Destination details' },
    loadComponent: () =>
      import('./destination-details').then((module) => module.DestinationDetailsPage),
  },
];
