import { computed, inject, Injectable, signal } from '@angular/core';
import { map, Observable, tap } from 'rxjs';

import { Event, EventCategory, EventFormValue, EventPhoto } from '../models/event.model';
import { EventDto, EventInput, EventsApi, NewEventPhoto } from '../api/catalog.api';

const PLACEHOLDER = '/images/samples/deco-01.svg';

/** 'YYYY-MM-DD' -> local midnight, so the calendar day never shifts with the timezone. */
const parseDate = (value: string): Date => {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** Local calendar day of a Date as 'YYYY-MM-DD'. */
const formatDate = (date: Date): string => {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const toEvent = (dto: EventDto): Event => {
  const photos: EventPhoto[] = dto.photos.map((p) => ({
    id: p.id,
    eventId: p.eventId,
    imageUrl: p.imageUrl,
    thumbnailUrl: p.thumbnailUrl,
    caption: p.caption ?? undefined,
    sortOrder: p.sortOrder,
  }));
  return {
    id: dto.id,
    title: dto.title,
    category: dto.category,
    location: dto.location,
    eventDate: parseDate(dto.eventDate),
    description: dto.description,
    coverImage: dto.coverImage ?? PLACEHOLDER,
    thumbnailUrl: dto.thumbnailUrl ?? dto.coverImage ?? PLACEHOLDER,
    totalPhotos: dto.totalPhotos,
    isFeatured: dto.isFeatured,
    photos,
  };
};

const toInput = (value: EventFormValue): EventInput => ({
  title: value.title,
  category: String(value.category),
  location: value.location,
  eventDate: formatDate(value.eventDate),
  description: value.description || null,
  isFeatured: value.isFeatured,
});

/**
 * Event store backed by Angular signals and the Palmo Events API (/events). The list is
 * loaded once on first use; admin changes go to the API and the store is updated from the
 * server's answer, so every page reading these signals stays current.
 */
@Injectable({ providedIn: 'root' })
export class EventService {
  private readonly api = inject(EventsApi);

  private readonly _events = signal<Event[]>([]);
  private readonly _loading = signal(false);
  private readonly _loaded = signal(false);
  private readonly _error = signal<string | null>(null);

  /** Read-only view of all events. */
  readonly events = this._events.asReadonly();
  /** True until the first load has finished (pages show a placeholder rather than "not found"). */
  readonly loading = computed(() => this._loading() || (!this._loaded() && !this._error()));
  readonly loaded = this._loaded.asReadonly();
  readonly error = this._error.asReadonly();

  /** Events flagged as featured, newest first. */
  readonly featured = computed(() =>
    this._events()
      .filter((e) => e.isFeatured)
      .sort((a, b) => b.eventDate.getTime() - a.eventDate.getTime()),
  );

  constructor() {
    this.reload();
  }

  /** (Re)loads every event with its photos from the API. */
  reload(): void {
    this._loading.set(true);
    this._error.set(null);
    this.api.list().subscribe({
      next: (list) => {
        this._events.set(list.map(toEvent));
        this._loaded.set(true);
        this._loading.set(false);
      },
      error: () => {
        this._error.set('Events could not be loaded. Please try again shortly.');
        this._loading.set(false);
      },
    });
  }

  getById(id: string): Event | undefined {
    return this._events().find((e) => e.id === id);
  }

  /** Reactive selector for a single event. */
  selectById(id: string) {
    return computed(() => this._events().find((e) => e.id === id));
  }

  /** Reactive selector for all events in a category, newest first. */
  selectByCategory(category: EventCategory | string) {
    return computed(() => this.getByCategory(category));
  }

  /** Category fetch, newest first (reactive when read inside a computed/template). */
  getByCategory(category: EventCategory | string): Event[] {
    return this._events()
      .filter((e) => e.category === category)
      .sort((a, b) => b.eventDate.getTime() - a.eventDate.getTime());
  }

  create(value: EventFormValue): Observable<Event> {
    return this.api.create(toInput(value)).pipe(
      map(toEvent),
      tap((event) => this._events.update((list) => [event, ...list])),
    );
  }

  update(id: string, value: EventFormValue): Observable<Event> {
    return this.api.update(id, toInput(value)).pipe(
      map(toEvent),
      tap((event) => this.replace(event)),
    );
  }

  delete(id: string): Observable<void> {
    return this.api.delete(id).pipe(
      tap(() => this._events.update((list) => list.filter((e) => e.id !== id))),
    );
  }

  /** Adds uploaded images (see ImagesApi.uploadVariants) to the event's gallery. */
  addPhotos(eventId: string, photos: NewEventPhoto[], coverUploadedImageId?: string): Observable<Event> {
    return this.api.addPhotos(eventId, photos, coverUploadedImageId).pipe(
      map(toEvent),
      tap((event) => this.replace(event)),
    );
  }

  reorderPhotos(eventId: string, photoIds: string[]): Observable<Event> {
    return this.api.reorderPhotos(eventId, photoIds).pipe(
      map(toEvent),
      tap((event) => this.replace(event)),
    );
  }

  removePhoto(eventId: string, photoId: string): Observable<Event> {
    return this.api.removePhoto(eventId, photoId).pipe(
      map(toEvent),
      tap((event) => this.replace(event)),
    );
  }

  private replace(event: Event): void {
    this._events.update((list) =>
      list.some((e) => e.id === event.id) ? list.map((e) => (e.id === event.id ? event : e)) : [event, ...list],
    );
  }
}

