import { Routes } from '@angular/router';

import { adminGuard, adminHomeGuard } from '../../core/guards/auth.guards';
import { AdminLayoutComponent } from './admin-layout/admin-layout';

/**
 * Back-office routes (lazy-loaded from app.routes, which requires sign-in).
 * Customers, products and invoices are for every signed-in user; website content and settings are ADMIN-only.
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
      // --- Business (every signed-in user) ---------------------------------------
      {
        path: 'customers',
        title: 'Customers · Palmo Events',
        loadComponent: () =>
          import('./customers/customer-list/customer-list').then((m) => m.CustomerListComponent),
      },
      {
        path: 'customers/new',
        title: 'New customer · Palmo Events',
        loadComponent: () =>
          import('./customers/customer-form/customer-form').then((m) => m.CustomerFormComponent),
      },
      {
        path: 'customers/:id',
        title: 'Customer · Palmo Events',
        loadComponent: () =>
          import('./customers/customer-detail/customer-detail').then((m) => m.CustomerDetailComponent),
      },
      {
        path: 'customers/:id/edit',
        title: 'Edit customer · Palmo Events',
        loadComponent: () =>
          import('./customers/customer-form/customer-form').then((m) => m.CustomerFormComponent),
      },
      {
        path: 'products',
        title: 'Products and services · Palmo Events',
        loadComponent: () =>
          import('./products/product-list/product-list').then((m) => m.ProductListComponent),
      },
      {
        path: 'products/new',
        title: 'New product · Palmo Events',
        loadComponent: () =>
          import('./products/product-form/product-form').then((m) => m.ProductFormComponent),
      },
      {
        path: 'products/:id/edit',
        title: 'Edit product · Palmo Events',
        loadComponent: () =>
          import('./products/product-form/product-form').then((m) => m.ProductFormComponent),
      },
      {
        path: 'invoices',
        title: 'Invoices · Palmo Events',
        loadComponent: () =>
          import('./invoices/invoice-list/invoice-list').then((m) => m.InvoiceListComponent),
      },
      {
        path: 'invoices/new',
        title: 'New invoice · Palmo Events',
        loadComponent: () =>
          import('./invoices/invoice-editor/invoice-editor').then((m) => m.InvoiceEditorComponent),
      },
      {
        path: 'invoices/:id',
        title: 'Invoice · Palmo Events',
        loadComponent: () =>
          import('./invoices/invoice-detail/invoice-detail').then((m) => m.InvoiceDetailComponent),
      },
      {
        path: 'invoices/:id/edit',
        title: 'Edit invoice · Palmo Events',
        loadComponent: () =>
          import('./invoices/invoice-editor/invoice-editor').then((m) => m.InvoiceEditorComponent),
      },
      {
        path: 'invoices/:id/preview',
        title: 'Invoice preview · Palmo Events',
        loadComponent: () =>
          import('./invoices/invoice-preview/invoice-preview').then((m) => m.InvoicePreviewComponent),
      },

      // --- Payments and transactions (ADMIN) ---------------------------------------
      {
        path: 'payments',
        title: 'Payments · Palmo Events',
        canActivate: [adminGuard],
        loadComponent: () => import('./payments/payment-list/payment-list').then((m) => m.PaymentListComponent),
      },
      {
        path: 'transactions',
        title: 'Transactions · Palmo Events',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./transactions/transaction-list/transaction-list').then((m) => m.TransactionListComponent),
      },
      {
        path: 'transactions/:id',
        title: 'Transaction · Palmo Events',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./transactions/transaction-detail/transaction-detail').then((m) => m.TransactionDetailComponent),
      },

      {
        path: 'finance',
        title: 'Finance · Palmo Events',
        canActivate: [adminGuard],
        loadComponent: () => import('./reports/finance-dashboard/finance-dashboard').then((m) => m.FinanceDashboardComponent),
      },
      { path: 'reports', pathMatch: 'full', redirectTo: 'reports/invoices' },
      {
        path: 'reports/:name',
        title: 'Reports · Palmo Events',
        canActivate: [adminGuard],
        loadComponent: () => import('./reports/report-viewer/report-viewer').then((m) => m.ReportViewerComponent),
      },
      {
        path: 'taxes/report',
        title: 'Tax report · Palmo Events',
        canActivate: [adminGuard],
        loadComponent: () => import('./taxes/tax-report/tax-report').then((m) => m.TaxReportComponent),
      },
      {
        path: 'settings/tax-rates',
        title: 'Tax jurisdictions and rates · Palmo Events',
        canActivate: [adminGuard],
        loadComponent: () => import('./taxes/tax-rates/tax-rates').then((m) => m.TaxRatesComponent),
      },

      // --- Settings (ADMIN) ---------------------------------------------------------
      {
        path: 'settings',
        title: 'Company settings · Palmo Events',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./settings/company-settings/company-settings').then((m) => m.CompanySettingsComponent),
      },
      {
        path: 'settings/product-categories',
        title: 'Product categories · Palmo Events',
        canActivate: [adminGuard],
        data: { kind: 'product-categories' },
        loadComponent: () =>
          import('./settings/reference-list/reference-list').then((m) => m.ReferenceListComponent),
      },
      {
        path: 'settings/tax-categories',
        title: 'Tax categories · Palmo Events',
        canActivate: [adminGuard],
        data: { kind: 'tax-categories' },
        loadComponent: () =>
          import('./settings/reference-list/reference-list').then((m) => m.ReferenceListComponent),
      },

      {
        path: 'users',
        title: 'Users · Palmo Events',
        canActivate: [adminGuard],
        loadComponent: () => import('./users/user-list').then((m) => m.UserListComponent),
      },
      {
        path: 'audit-logs',
        title: 'Audit log · Palmo Events',
        canActivate: [adminGuard],
        loadComponent: () => import('./audit-log/audit-log').then((m) => m.AuditLogComponent),
      },
      {
        path: 'reminders',
        title: 'Overdue reminders · Palmo Events',
        canActivate: [adminGuard],
        loadComponent: () => import('./reminders/overdue-reminders').then((m) => m.OverdueRemindersComponent),
      },

      // --- Website content (ADMIN) ------------------------------------------------------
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
