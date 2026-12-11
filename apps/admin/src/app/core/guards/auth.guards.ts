import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../../features/auth/services/auth.service';

export const authGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(AuthService)
    .restore()
    .pipe(map((admin) => !!admin || router.createUrlTree(['/login'])));
};

export const guestGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(AuthService)
    .restore()
    .pipe(map((admin) => !admin || router.createUrlTree(['/dashboard'])));
};

export const ownerGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(AuthService).restore().pipe(map(admin => admin?.role === 'OWNER' || router.createUrlTree(['/dashboard'])));
};
