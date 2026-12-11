import type { Routes } from '@angular/router';

const list = () => import('./agency-list').then(module => module.AgencyList);
const inquiry = () => import('./inquiry-detail').then(module => module.InquiryPage);
export const inquiryRoutes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: list },
  { path: 'new', loadComponent: inquiry },
  { path: ':id', loadComponent: inquiry },
];
export const customerRoutes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: list },
  { path: ':id', loadComponent: () => import('./customer-detail').then(module => module.CustomerPage) },
];
