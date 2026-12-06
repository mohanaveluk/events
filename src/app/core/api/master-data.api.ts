import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { API_BASE_URL, ApiResponse, SKIP_ERROR_TOAST } from './api.models';
import {
  CompanySettings,
  CompanySettingsUpdate,
  Customer,
  CustomerInput,
  CustomerQuery,
  Paged,
  Product,
  ProductCategory,
  ProductInput,
  ProductQuery,
  TaxCategory,
} from './master-data.models';

/** Query object -> HttpParams, dropping empty values. */
export const toParams = (query: object = {}): HttpParams => {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params = params.set(key, String(value));
  }
  return params;
};

/**
 * For saves whose errors the form shows itself (field by field plus an alert),
 * so the global error toast is suppressed.
 */
const quiet = () => ({ context: new HttpContext().set(SKIP_ERROR_TOAST, true) });

const data = <T>(o: Observable<ApiResponse<T>>) => o.pipe(map((r) => r.data));
const page = <T>(o: Observable<ApiResponse<T[]>>): Observable<Paged<T>> =>
  o.pipe(
    map((r) => ({
      items: r.data,
      total: r.meta?.total ?? r.data.length,
      page: r.meta?.page ?? 1,
      pageSize: r.meta?.pageSize ?? r.data.length,
    })),
  );

@Injectable({ providedIn: 'root' })
export class CompanySettingsApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/company-settings`;

  get(): Observable<CompanySettings> {
    return data(this.http.get<ApiResponse<CompanySettings>>(this.url));
  }

  update(body: CompanySettingsUpdate): Observable<CompanySettings> {
    return data(this.http.put<ApiResponse<CompanySettings>>(this.url, body, quiet()));
  }
}

/** Shared shape of the two small reference lists (product categories, tax categories). */
abstract class ReferenceListApi<T, TInput> {
  protected readonly http = inject(HttpClient);
  protected abstract readonly url: string;

  list(includeInactive = false): Observable<T[]> {
    return data(this.http.get<ApiResponse<T[]>>(this.url, { params: toParams({ includeInactive }) }));
  }

  create(body: TInput): Observable<T> {
    return data(this.http.post<ApiResponse<T>>(this.url, body, quiet()));
  }

  update(id: string, body: Partial<TInput>): Observable<T> {
    return data(this.http.put<ApiResponse<T>>(`${this.url}/${id}`, body, quiet()));
  }

  setStatus(id: string, isActive: boolean): Observable<T> {
    return data(this.http.patch<ApiResponse<T>>(`${this.url}/${id}/status`, { isActive }));
  }

  remove(id: string): Observable<void> {
    return data(this.http.delete<ApiResponse<void>>(`${this.url}/${id}`));
  }
}

export type ProductCategoryInput = Pick<ProductCategory, 'name' | 'description' | 'sortOrder'>;
export type TaxCategoryInput = Pick<TaxCategory, 'code' | 'name' | 'description' | 'sortOrder'>;

@Injectable({ providedIn: 'root' })
export class ProductCategoriesApi extends ReferenceListApi<ProductCategory, ProductCategoryInput> {
  protected readonly url = `${inject(API_BASE_URL)}/product-categories`;
}

@Injectable({ providedIn: 'root' })
export class TaxCategoriesApi extends ReferenceListApi<TaxCategory, TaxCategoryInput> {
  protected readonly url = `${inject(API_BASE_URL)}/tax-categories`;
}

@Injectable({ providedIn: 'root' })
export class ProductsApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/products`;

  list(query: ProductQuery): Observable<Paged<Product>> {
    return page(this.http.get<ApiResponse<Product[]>>(this.url, { params: toParams(query) }));
  }

  get(id: string): Observable<Product> {
    return data(this.http.get<ApiResponse<Product>>(`${this.url}/${id}`));
  }

  create(body: ProductInput): Observable<Product> {
    return data(this.http.post<ApiResponse<Product>>(this.url, body, quiet()));
  }

  update(id: string, body: Partial<ProductInput>): Observable<Product> {
    return data(this.http.put<ApiResponse<Product>>(`${this.url}/${id}`, body, quiet()));
  }

  setStatus(id: string, isActive: boolean): Observable<Product> {
    return data(this.http.patch<ApiResponse<Product>>(`${this.url}/${id}/status`, { isActive }));
  }

  remove(id: string): Observable<void> {
    return data(this.http.delete<ApiResponse<void>>(`${this.url}/${id}`));
  }
}

@Injectable({ providedIn: 'root' })
export class CustomersApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/customers`;

  list(query: CustomerQuery): Observable<Paged<Customer>> {
    return page(this.http.get<ApiResponse<Customer[]>>(this.url, { params: toParams(query) }));
  }

  get(id: string): Observable<Customer> {
    return data(this.http.get<ApiResponse<Customer>>(`${this.url}/${id}`));
  }

  create(body: CustomerInput): Observable<Customer> {
    return data(this.http.post<ApiResponse<Customer>>(this.url, body, quiet()));
  }

  update(id: string, body: Partial<CustomerInput>): Observable<Customer> {
    return data(this.http.put<ApiResponse<Customer>>(`${this.url}/${id}`, body, quiet()));
  }

  setStatus(id: string, isActive: boolean): Observable<Customer> {
    return data(this.http.patch<ApiResponse<Customer>>(`${this.url}/${id}/status`, { isActive }));
  }
}
