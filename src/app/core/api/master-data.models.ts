/** Shapes returned by the Palmo Events API for master data (step 5). */

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ListQuery {
  page?: number;
  pageSize?: number;
  /** Field name, `-` prefix for descending. */
  sort?: string;
  search?: string;
}

// --- Company settings -------------------------------------------------------------
export type RoundingMode = 'HALF_UP' | 'HALF_EVEN';
export type TaxRoundingLevel = 'LINE' | 'INVOICE';

export interface CompanySettings {
  companyName: string;
  legalName: string | null;
  logoUrl: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  taxIdentifier: string | null;
  registrationInfo: string | null;
  currency: string;
  timezone: string;
  invoicePrefix: string;
  invoiceNumberPadding: number;
  defaultPaymentTermsDays: number;
  roundingMode: RoundingMode;
  taxRoundingLevel: TaxRoundingLevel;
  paymentInstructions: string | null;
  bankDetails: string | null;
  acceptedPaymentMethods: string | null;
  termsAndConditions: string | null;
  cancellationPolicy: string | null;
  refundPolicy: string | null;
  invoiceFooterNotes: string | null;
  showSignatureSection: boolean;
  invoiceNumberExample: string;
  updatedAt: string;
}

export type CompanySettingsUpdate = Partial<Omit<CompanySettings, 'invoiceNumberExample' | 'updatedAt'>>;

// --- Reference lists ----------------------------------------------------------------
export interface ProductCategory {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount?: number;
}

export interface TaxCategory {
  id: string;
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
}

// --- Products ------------------------------------------------------------------------
export type ProductType = 'PRODUCT' | 'SERVICE' | 'RENTAL' | 'CHARGE';

export const PRODUCT_TYPES: { value: ProductType; label: string; hint: string }[] = [
  { value: 'RENTAL', label: 'Rental', hint: 'Rented and returned: chairs, tables, LED screens' },
  { value: 'PRODUCT', label: 'Product', hint: 'Sold outright: fresh flowers, consumables' },
  { value: 'SERVICE', label: 'Service', hint: 'Work performed: design, coordination' },
  { value: 'CHARGE', label: 'Charge', hint: 'Fees: delivery, setup, pickup, cleaning' },
];

export const STANDARD_UNITS = ['Each', 'Hour', 'Day', 'Set', 'Bundle', 'Other'];

/** Tax category suggested for a new product of each type (the user can change it). */
export const DEFAULT_TAX_CODE: Record<ProductType, string> = {
  RENTAL: 'RENTAL',
  PRODUCT: 'SALE',
  SERVICE: 'SERVICE',
  CHARGE: 'DELIVERY',
};

export interface Product {
  id: string;
  productCode: string;
  productName: string;
  description: string | null;
  categoryId: string;
  categoryName: string | null;
  productType: ProductType;
  unitOfMeasure: string;
  /** Decimal string, e.g. "4.50". */
  defaultRate: string;
  /** Present for ADMIN only. */
  costPrice?: string | null;
  taxCategoryId: string;
  taxCategoryCode: string | null;
  taxCategoryName: string | null;
  isTaxable: boolean;
  isActive: boolean;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductInput {
  productCode?: string;
  productName: string;
  description?: string | null;
  categoryId: string;
  productType: ProductType;
  unitOfMeasure?: string;
  defaultRate: string;
  costPrice?: string | null;
  taxCategoryId: string;
  isTaxable?: boolean;
  imageUrl?: string | null;
}

export interface ProductQuery extends ListQuery {
  categoryId?: string;
  productType?: ProductType;
  taxCategoryId?: string;
  isActive?: boolean;
}

// --- Customers -----------------------------------------------------------------------
export type CustomerType = 'INDIVIDUAL' | 'BUSINESS';

export interface Customer {
  id: string;
  customerCode: string;
  customerType: CustomerType;
  firstName: string | null;
  lastName: string | null;
  businessName: string | null;
  displayName: string;
  email: string | null;
  phoneNumber: string | null;
  alternatePhone: string | null;
  billingAddressLine1: string | null;
  billingAddressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string;
  taxIdentifier: string | null;
  isTaxExempt: boolean;
  taxExemptNumber: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CustomerInput = Partial<
  Omit<Customer, 'id' | 'customerCode' | 'displayName' | 'isActive' | 'createdAt' | 'updatedAt'>
> & { customerType: CustomerType };

export interface CustomerQuery extends ListQuery {
  customerType?: CustomerType;
  isActive?: boolean;
}
