import { inject } from '@angular/core';
import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { AdminNotifications } from '../../shared/ui/admin-feedback';
import { AuthService } from '../auth/services/auth.service';

const owner: CanActivateFn = () => {
  if (inject(AuthService).admin()?.role === 'OWNER') return true;
  inject(AdminNotifications).show('error', 'Permission denied', 'Only owners can access bookings.');
  return inject(Router).createUrlTree(['/dashboard']);
};

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [owner], loadComponent: () => import('./booking-list').then((m) => m.BookingList) },
  { path: 'new', canActivate: [owner], loadComponent: () => import('./booking-create').then((m) => m.BookingCreate) },
  { path: ':id', canActivate: [owner], loadComponent: () => import('./booking-detail').then((m) => m.BookingDetailPage) },
];
