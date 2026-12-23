import { Routes } from '@angular/router';

import { MainLayoutComponent } from './layouts/main-layout/main-layout';
import { authGuard, guestGuard } from './core/guards/auth.guards';

export const routes: Routes = [
  // Back office and sign-in pages are declared first so they aren't captured by the
  // public :categorySlug wildcard child below.
  {
    path: 'admin',
    canActivate: [authGuard],
    loadChildren: () => import('./features/admin/admin.routes'),
  },
  {
    path: 'login',
    title: 'Sign in · Palmo Events',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login/login').then((m) => m.LoginComponent),
  },
  {
    path: 'register',
    title: 'Request access · Palmo Events',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/register/register').then((m) => m.RegisterComponent),
  },
  {
    path: 'forgot-password',
    title: 'Forgot password · Palmo Events',
    loadComponent: () =>
      import('./features/auth/forgot-password/forgot-password').then((m) => m.ForgotPasswordComponent),
  },
  {
    path: 'reset-password',
    title: 'Reset password · Palmo Events',
    loadComponent: () =>
      import('./features/auth/reset-password/reset-password').then((m) => m.ResetPasswordComponent),
  },

  // Public site
  {
    path: '',
    component: MainLayoutComponent,
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Palmo Event Decorations · Elegant Celebrations',
        loadComponent: () => import('./features/home/home').then((m) => m.HomeComponent),
      },
      {
        path: 'gallery',
        title: 'Gallery · Palmo Event Decorations',
        loadComponent: () => import('./features/gallery/gallery').then((m) => m.GalleryComponent),
      },
      {
        path: 'contact',
        title: 'Contact · Palmo Event Decorations',
        loadComponent: () => import('./features/contact/contact').then((m) => m.ContactComponent),
      },
      {
        path: 'pricingadm',
        title: 'Pricing · Palmo Event Decorations',
        loadComponent: () => import('./features/pricing/pricing').then((m) => m.PricingComponent),
      },
      {
        path: 'pricing/:packageId',
        title: 'Package · Palmo Event Decorations',
        loadComponent: () =>
          import('./features/pricing/pricing-package-detail/pricing-package-detail').then(
            (m) => m.PricingPackageDetailComponent,
          ),
      },
      {
        path: 'event/:id',
        title: 'Event · Palmo Event Decorations',
        loadComponent: () =>
          import('./features/events/event-detail/event-detail').then((m) => m.EventDetailComponent),
      },
      // Temple Pooja was renamed House Pooja; keep old links working.
      { path: 'temple-pooja', redirectTo: 'house-pooja', pathMatch: 'full' },
      {
        // Category landing pages: /arangetram, /wedding, /half-saree, …
        path: ':categorySlug',
        title: 'Decorations · Palmo Event Decorations',
        loadComponent: () =>
          import('./features/events/event-list/event-list').then((m) => m.EventListComponent),
      },
    ],
  },

  { path: '**', redirectTo: '' },
];
