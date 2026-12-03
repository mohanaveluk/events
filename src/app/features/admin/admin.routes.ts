import { Routes } from '@angular/router';

import { adminGuard, adminHomeGuard } from '../../core/guards/auth.guards';
import { AdminLayoutComponent } from './admin-layout/admin-layout';

/**
 * Back-office routes (lazy-loaded from app.routes, which requires sign-in).
 * Website content management is ADMIN-only; every signed-in user has a profile.
 * The API enforces the same rules independently.
 */
const ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminLayoutComponent,
    children: [
      {
        path: '',
        title: 'Admin · Dashboard',
        canActivate: [adminHomeGuard],
        loadComponent: () => import('./dashboard/dashboard').then((m) => m.DashboardComponent),
      },
      {
        path: 'profile',
        title: 'My profile · Palmo Events',
        loadComponent: () => import('./profile/profile').then((m) => m.ProfileComponent),
      },
      {
        path: 'events',
        title: 'Admin · Manage Events',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./event-management/event-management').then((m) => m.EventManagementComponent),
      },
      {
        path: 'events/new',
        title: 'Admin · New Event',
        canActivate: [adminGuard],
        loadComponent: () => import('./event-form/event-form').then((m) => m.EventFormComponent),
      },
      {
        path: 'events/edit/:id',
        title: 'Admin · Edit Event',
        canActivate: [adminGuard],
        loadComponent: () => import('./event-form/event-form').then((m) => m.EventFormComponent),
      },
      {
        path: 'upload-gallery/:eventId',
        title: 'Admin · Upload Gallery',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./gallery-upload/gallery-upload').then((m) => m.GalleryUploadComponent),
      },
      {
        path: 'pricing',
        title: 'Admin · Pricing Packages',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./pricing-management/pricing-management').then((m) => m.PricingManagementComponent),
      },
    ],
  },
];

export default ADMIN_ROUTES;
