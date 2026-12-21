import { computed, inject, Injectable, Signal, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';

import {
  ComparisonRow,
  PricingDesign,
  PricingPackage,
} from '../models/pricing.model';
import { PricingPackageInput, PricingPackagesApi } from '../api/catalog.api';

/**
 * Pricing store backed by Angular signals and the Palmo Events API (/pricing-packages).
 * Packages are loaded once on first use; admin changes go to the API and the store is
 * updated from the server's answer.
 *
 * Core hierarchy: Package → Design Module → Images.
 */
@Injectable({ providedIn: 'root' })
export class PricingService {
  private readonly api = inject(PricingPackagesApi);

  private readonly _packages = signal<PricingPackage[]>([]);
  private readonly _loading = signal(false);
  private readonly _loaded = signal(false);
  private readonly _error = signal<string | null>(null);

  /** True until the first load has finished. */
  readonly loading = computed(() => this._loading() || (!this._loaded() && !this._error()));
  readonly loaded = this._loaded.asReadonly();
  readonly error = this._error.asReadonly();

  constructor() {
    this.reload();
  }

  /** (Re)loads every package from the API. */
  reload(): void {
    this._loading.set(true);
    this._error.set(null);
    this.api.list().subscribe({
      next: (list) => {
        this._packages.set(list);
        this._loaded.set(true);
        this._loading.set(false);
      },
      error: () => {
        this._error.set('Pricing could not be loaded. Please try again shortly.');
        this._loading.set(false);
      },
    });
  }

  /** Packages ordered by `sortOrder` (then price). */
  private readonly _sorted = computed(() =>
    [...this._packages()].sort((a, b) => a.sortOrder - b.sortOrder || a.price - b.price),
  );

  /** Reactive list of all packages. */
  getPackages(): Signal<PricingPackage[]> {
    return this._sorted;
  }

  /** Convenience alias used by templates. */
  readonly packages = this._sorted;

  readonly popular = computed(() => this._packages().find((p) => p.isPopular));

  getPackageById(id: string): PricingPackage | undefined {
    return this._packages().find((p) => p.id === id);
  }

  /** Reactive selector for a single package. */
  selectPackageById(id: string) {
    return computed(() => this._packages().find((p) => p.id === id));
  }

  getDesignsByPackageId(packageId: string): PricingDesign[] {
    return [...(this.getPackageById(packageId)?.designs ?? [])].sort(
      (a, b) => a.sortOrder - b.sortOrder,
    );
  }

  getDesignById(packageId: string, designId: string): PricingDesign | undefined {
    return this.getPackageById(packageId)?.designs.find((d) => d.id === designId);
  }

  /** Fixed comparison matrix rows; inclusion is derived from feature titles. */
  readonly comparisonRows: ComparisonRow[] = [
    { label: 'Backdrop', keywords: ['backdrop', 'wall'] },
    { label: 'Floral Decoration', keywords: ['floral', 'flower', 'garland'] },
    { label: 'LED Lighting', keywords: ['led', 'lighting', 'uplighting'] },
    { label: 'Entrance Decoration', keywords: ['entrance', 'arch', 'tunnel'] },
    { label: 'Photo Booth', keywords: ['photo booth', 'photo area', 'photo zone'] },
    { label: 'Fresh Flowers', keywords: ['fresh flower'] },
    { label: 'VIP Setup', keywords: ['vip'] },
  ];

  /** True when a package has an included feature matching any keyword. */
  hasFeature(pkg: PricingPackage, keywords: string[]): boolean {
    return pkg.features.some(
      (f) =>
        f.included && keywords.some((k) => f.title.toLowerCase().includes(k.toLowerCase())),
    );
  }

  // ---- Admin CRUD (ADMIN) ----
  create(value: PricingPackageInput): Observable<PricingPackage> {
    return this.api.create(value).pipe(tap((pkg) => this._packages.update((list) => [...list, pkg])));
  }

  /** Replaces the package (features, add-ons, designs and images included). */
  update(id: string, value: PricingPackageInput): Observable<PricingPackage> {
    return this.api
      .update(id, value)
      .pipe(tap((pkg) => this._packages.update((list) => list.map((p) => (p.id === id ? pkg : p)))));
  }

  delete(id: string): Observable<void> {
    return this.api.delete(id).pipe(tap(() => this._packages.update((list) => list.filter((p) => p.id !== id))));
  }
}
