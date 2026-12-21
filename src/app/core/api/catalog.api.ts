import { HttpClient, HttpContext, HttpEvent, HttpEventType } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { filter, map, Observable } from 'rxjs';

import { API_BASE_URL, ApiResponse, SKIP_AUTH, SKIP_ERROR_TOAST } from './api.models';
import { EventCategory } from '../models/event.model';
import { PricingAddon, PricingFeature, PricingPackage } from '../models/pricing.model';

// ---- Wire shapes ------------------------------------------------------------------

export interface EventPhotoDto {
  id: string;
  eventId: string;
  imageUrl: string;
  displayUrl: string | null;
  thumbnailUrl: string;
  caption: string | null;
  sortOrder: number;
}

export interface EventDto {
  id: string;
  title: string;
  category: EventCategory | string;
  location: string;
  /** Calendar date, YYYY-MM-DD. */
  eventDate: string;
  description: string;
  coverImage: string | null;
  thumbnailUrl: string | null;
  totalPhotos: number;
  isFeatured: boolean;
  photos: EventPhotoDto[];
}

export interface EventInput {
  title: string;
  category: string;
  location: string;
  /** YYYY-MM-DD */
  eventDate: string;
  description: string | null;
  isFeatured: boolean;
}

export interface NewEventPhoto {
  uploadedImageId: string;
  caption?: string | null;
}

export interface PricingPackageInput {
  packageName: string;
  category: string;
  price: number;
  badge?: string | null;
  shortDescription: string;
  isPopular: boolean;
  sortOrder?: number;
  features: PricingFeature[];
  addons: PricingAddon[];
  designs: {
    id?: string;
    name: string;
    description?: string | null;
    coverImage?: string;
    sortOrder?: number;
    images: {
      id?: string;
      thumbnail: string;
      display: string;
      original: string;
      alt?: string | null;
      caption?: string | null;
      sortOrder?: number;
    }[];
  }[];
}

/** Bucket folder an upload goes to: events/<context>/<entityId>/ */
export type ImageContext = 'gallery' | 'cover' | 'pricing-design';

export interface UploadedImage {
  id: string;
  context: ImageContext;
  entityId: string | null;
  imageUrl: string;
  displayUrl: string | null;
  thumbnailUrl: string | null;
  imageName: string | null;
  imageSize: number | null;
  mimeType: string | null;
  width: number | null;
  height: number | null;
  createdAt: string;
}

/** Progress (0-100) while sending, then the stored image once the server has answered. */
export interface UploadProgress {
  progress: number;
  result?: UploadedImage;
}

// ---- Clients ----------------------------------------------------------------------

const data = <T>(o: Observable<ApiResponse<T>>) => o.pipe(map((r) => r.data));

/**
 * Public catalog reads go out without a token (and without the global error toast): the
 * public site must keep working for visitors and for a signed-in user with a stale session.
 */
const publicRead = () => ({ context: new HttpContext().set(SKIP_AUTH, true).set(SKIP_ERROR_TOAST, true) });

/** Portfolio events: public reads, ADMIN writes. */
@Injectable({ providedIn: 'root' })
export class EventsApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/events`;

  list(): Observable<EventDto[]> {
    return data(this.http.get<ApiResponse<EventDto[]>>(this.url, publicRead()));
  }

  get(id: string): Observable<EventDto> {
    return data(this.http.get<ApiResponse<EventDto>>(`${this.url}/${encodeURIComponent(id)}`, publicRead()));
  }

  create(body: EventInput): Observable<EventDto> {
    return data(this.http.post<ApiResponse<EventDto>>(this.url, body));
  }

  update(id: string, body: Partial<EventInput>): Observable<EventDto> {
    return data(this.http.put<ApiResponse<EventDto>>(`${this.url}/${encodeURIComponent(id)}`, body));
  }

  delete(id: string): Observable<void> {
    return data(this.http.delete<ApiResponse<void>>(`${this.url}/${encodeURIComponent(id)}`));
  }

  /** Attaches images uploaded for this event; coverUploadedImageId becomes the cover. */
  addPhotos(id: string, photos: NewEventPhoto[], coverUploadedImageId?: string): Observable<EventDto> {
    return data(
      this.http.post<ApiResponse<EventDto>>(`${this.url}/${encodeURIComponent(id)}/photos`, {
        photos,
        ...(coverUploadedImageId ? { coverUploadedImageId } : {}),
      }),
    );
  }

  /** Saves the gallery order: every photo id once, first = cover. */
  reorderPhotos(id: string, photoIds: string[]): Observable<EventDto> {
    return data(this.http.put<ApiResponse<EventDto>>(`${this.url}/${encodeURIComponent(id)}/photos/order`, { photoIds }));
  }

  /** Soft delete: the photo is hidden; the uploaded file is kept. */
  removePhoto(id: string, photoId: string): Observable<EventDto> {
    return data(this.http.delete<ApiResponse<EventDto>>(`${this.url}/${encodeURIComponent(id)}/photos/${photoId}`));
  }
}

/** Pricing packages: public reads, ADMIN writes (PUT replaces the whole package). */
@Injectable({ providedIn: 'root' })
export class PricingPackagesApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/pricing-packages`;

  list(): Observable<PricingPackage[]> {
    return data(this.http.get<ApiResponse<PricingPackage[]>>(this.url, publicRead()));
  }

  create(body: PricingPackageInput): Observable<PricingPackage> {
    return data(this.http.post<ApiResponse<PricingPackage>>(this.url, body));
  }

  update(id: string, body: PricingPackageInput): Observable<PricingPackage> {
    return data(this.http.put<ApiResponse<PricingPackage>>(`${this.url}/${encodeURIComponent(id)}`, body));
  }

  delete(id: string): Observable<void> {
    return data(this.http.delete<ApiResponse<void>>(`${this.url}/${encodeURIComponent(id)}`));
  }
}

/** Image uploads to the media bucket (ADMIN). */
@Injectable({ providedIn: 'root' })
export class ImagesApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/images`;

  /**
   * Uploads one file and has the server make original / display / thumbnail sizes, stored
   * under events/<context>/<entityId>/. Emits upload progress, then the stored image.
   */
  uploadVariants(file: File, context: ImageContext, entityId?: string): Observable<UploadProgress> {
    const form = new FormData();
    form.append('context', context);
    if (entityId) form.append('entityId', entityId);
    form.append('file', file, file.name);
    return this.http
      .post<ApiResponse<UploadedImage>>(`${this.url}/upload-variants`, form, {
        reportProgress: true,
        observe: 'events',
        // The caller marks the file as failed and shows the reason itself.
        context: new HttpContext().set(SKIP_ERROR_TOAST, true),
      })
      .pipe(
        map((e: HttpEvent<ApiResponse<UploadedImage>>): UploadProgress | null => {
          if (e.type === HttpEventType.UploadProgress) {
            // Hold at 95% until the server has resized and stored the image.
            return { progress: e.total ? Math.min(95, Math.round((95 * e.loaded) / e.total)) : 50 };
          }
          if (e.type === HttpEventType.Response) return { progress: 100, result: e.body!.data };
          return null;
        }),
        filter((p): p is UploadProgress => p !== null),
      );
  }
}
