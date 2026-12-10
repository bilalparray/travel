import { inject } from '@angular/core';
import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { AdminNotifications } from '../../shared/ui/admin-feedback';
import { AuthService } from '../auth/services/auth.service';
import type { HotelForm } from './hotel-form';
import type { RoomForm } from './room-form';

const ownerOnly: CanActivateFn = () => {
  if (inject(AuthService).admin()?.role === 'OWNER') return true;
  inject(AdminNotifications).show(
    'error',
    'Permission denied',
    'Only owners can edit hotels and room categories.',
  );
  return inject(Router).createUrlTree(['/hotels']);
};
const hotelForm = {
  canActivate: [ownerOnly],
  canDeactivate: [(component: HotelForm) => component.canLeave()],
  loadComponent: () => import('./hotel-form').then((module) => module.HotelForm),
};
const roomForm = {
  canActivate: [ownerOnly],
  canDeactivate: [(component: RoomForm) => component.canLeave()],
  loadComponent: () => import('./room-form').then((module) => module.RoomForm),
};
export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./hotel-list').then((module) => module.HotelList),
  },
  { path: 'new', data: { label: 'Add hotel' }, ...hotelForm },
  { path: ':id/edit', data: { label: 'Edit hotel' }, ...hotelForm },
  { path: ':id/rooms/new', data: { label: 'Add room category' }, ...roomForm },
  { path: ':id/rooms/:roomId/edit', data: { label: 'Edit room category' }, ...roomForm },
  {
    path: ':id/rooms/:roomId',
    data: { label: 'Room category details' },
    loadComponent: () => import('./room-details').then((module) => module.RoomDetailsPage),
  },
  {
    path: ':id',
    data: { label: 'Hotel details' },
    loadComponent: () => import('./hotel-details').then((module) => module.HotelDetailsPage),
  },
];
