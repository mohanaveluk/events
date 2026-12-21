import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';

import { GalleryUploadComponent } from '../../features/admin/gallery-upload/gallery-upload';
import { EventService } from '../services/event.service';
import { PricingService } from '../services/pricing.service';
import { EventDto, ImagesApi, UploadProgress } from './catalog.api';
import { SKIP_AUTH } from './api.models';
import { ConfirmService } from '../../shared/components/confirm-dialog/confirm-dialog';

const BASE = '/api/palmo-events/v1';

const eventDto = (over: Partial<EventDto> = {}): EventDto => ({
  id: 'arangetram-1',
  title: 'Kaveri Natya Yoga',
  category: 'Arangetram',
  location: 'San Antonio',
  eventDate: '2026-06-27',
  description: 'Lovely',
  coverImage: 'https://cdn.test/a-original.jpg',
  thumbnailUrl: 'https://cdn.test/a-thumb.jpg',
  totalPhotos: 1,
  isFeatured: true,
  photos: [
    {
      id: 'p1',
      eventId: 'arangetram-1',
      imageUrl: 'https://cdn.test/a-original.jpg',
      displayUrl: null,
      thumbnailUrl: 'https://cdn.test/a-thumb.jpg',
      caption: null,
      sortOrder: 0,
    },
  ],
  ...over,
});

describe('catalog from the API', () => {
  let http: HttpTestingController;
  const toastr = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
  const confirm = { ask: vi.fn(() => of(true)) };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ToastrService, useValue: toastr },
        { provide: ConfirmService, useValue: confirm },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('EventService', () => {
    it('loads events without a token and keeps the calendar day in local time', () => {
      const service = TestBed.inject(EventService);
      expect(service.loading()).toBe(true);
      const req = http.expectOne(`${BASE}/events`);
      expect(req.request.context.get(SKIP_AUTH)).toBe(true);
      req.flush({ success: true, message: 'OK', data: [eventDto(), eventDto({ id: 'e2', coverImage: null, thumbnailUrl: null, photos: [], totalPhotos: 0, isFeatured: false })] });

      expect(service.loading()).toBe(false);
      const ev = service.getById('arangetram-1')!;
      expect([ev.eventDate.getFullYear(), ev.eventDate.getMonth(), ev.eventDate.getDate()]).toEqual([2026, 5, 27]);
      expect(ev.photos[0]).toMatchObject({ imageUrl: 'https://cdn.test/a-original.jpg', caption: undefined });
      expect(service.featured().map((e) => e.id)).toEqual(['arangetram-1']);
      // No photos yet: the placeholder keeps cards from showing a broken image.
      expect(service.getById('e2')!.coverImage).toBe('/images/samples/deco-01.svg');
    });

    it('reports a failed load instead of loading forever', () => {
      const service = TestBed.inject(EventService);
      http.expectOne(`${BASE}/events`).flush(null, { status: 503, statusText: 'Down' });
      expect(service.loading()).toBe(false);
      expect(service.error()).toContain('could not be loaded');
    });

    it('sends the form date as YYYY-MM-DD and adds the created event to the store', () => {
      const service = TestBed.inject(EventService);
      http.expectOne(`${BASE}/events`).flush({ success: true, message: 'OK', data: [] });

      let createdId = '';
      service
        .create({ title: 'Gala', category: 'Wedding', location: 'Austin', eventDate: new Date(2026, 8, 5), description: '', isFeatured: false })
        .subscribe((e) => (createdId = e.id));
      const req = http.expectOne({ method: 'POST', url: `${BASE}/events` });
      expect(req.request.body).toEqual({ title: 'Gala', category: 'Wedding', location: 'Austin', eventDate: '2026-09-05', description: null, isFeatured: false });
      req.flush({ success: true, message: 'Event created', data: eventDto({ id: 'new-1', title: 'Gala', photos: [], totalPhotos: 0 }) });
      expect(createdId).toBe('new-1');
      expect(service.events().map((e) => e.id)).toEqual(['new-1']);
    });
  });

  describe('PricingService', () => {
    it('loads packages from the API and replaces one after an update', () => {
      const service = TestBed.inject(PricingService);
      const pkg = { id: 'package-350', packageName: 'Silver', category: 'All Events', price: 350, shortDescription: 'x', features: [], addons: [], designs: [], isPopular: false, sortOrder: 1 };
      http.expectOne(`${BASE}/pricing-packages`).flush({ success: true, message: 'OK', data: [pkg] });
      expect(service.packages().map((p) => p.packageName)).toEqual(['Silver']);

      service.update('package-350', { ...pkg, isPopular: true }).subscribe();
      http.expectOne({ method: 'PUT', url: `${BASE}/pricing-packages/package-350` }).flush({ success: true, message: 'OK', data: { ...pkg, packageName: 'Silver Plus' } });
      expect(service.packages().map((p) => p.packageName)).toEqual(['Silver Plus']);
    });
  });

  describe('ImagesApi.uploadVariants', () => {
    it('posts the file with context and entityId, reports progress, then the stored image', () => {
      const api = TestBed.inject(ImagesApi);
      const seen: UploadProgress[] = [];
      api.uploadVariants(new File(['x'], 'stage.jpg', { type: 'image/jpeg' }), 'gallery', 'arangetram-1').subscribe((p) => seen.push(p));

      const req = http.expectOne(`${BASE}/images/upload-variants`);
      const form = req.request.body as FormData;
      expect(form.get('context')).toBe('gallery');
      expect(form.get('entityId')).toBe('arangetram-1');
      expect((form.get('file') as File).name).toBe('stage.jpg');

      req.event({ type: HttpEventType.UploadProgress, loaded: 50, total: 100 });
      req.flush({ success: true, message: 'OK', data: { id: 'img-1', imageUrl: '/o.jpg', thumbnailUrl: '/t.jpg' } });
      expect(seen[0].progress).toBe(48);
      expect(seen.at(-1)).toEqual({ progress: 100, result: expect.objectContaining({ id: 'img-1' }) });
    });
  });

  describe('GalleryUploadComponent', () => {
    it('uploads staged files to the API, then adds them to the event with the chosen cover', () => {
      const service = TestBed.inject(EventService);
      http.expectOne(`${BASE}/events`).flush({ success: true, message: 'OK', data: [eventDto()] });

      const fixture = TestBed.createComponent(GalleryUploadComponent);
      fixture.componentRef.setInput('eventId', 'arangetram-1');
      const cmp = fixture.componentInstance as unknown as {
        staged: () => { id: string; status: string }[];
        setCover(id: string): void;
        uploadAll(): void;
        uploading: () => boolean;
      };
      const input = { files: [new File(['a'], 'a.jpg', { type: 'image/jpeg' }), new File(['b'], 'b.jpg', { type: 'image/jpeg' })], value: '' };
      (fixture.componentInstance as unknown as { onBrowse(e: unknown): void }).onBrowse({ target: input });
      expect(cmp.staged()).toHaveLength(2);
      cmp.setCover(cmp.staged()[1].id);

      cmp.uploadAll();
      const uploads = http.match(`${BASE}/images/upload-variants`);
      expect(uploads).toHaveLength(2);
      uploads.forEach((req, i) => {
        expect((req.request.body as FormData).get('entityId')).toBe('arangetram-1');
        req.flush({ success: true, message: 'OK', data: { id: `img-${i + 1}`, imageUrl: `/o${i}.jpg`, thumbnailUrl: `/t${i}.jpg` } });
      });

      const attach = http.expectOne({ method: 'POST', url: `${BASE}/events/arangetram-1/photos` });
      expect(attach.request.body).toEqual({
        photos: [
          { uploadedImageId: 'img-1', caption: 'a' },
          { uploadedImageId: 'img-2', caption: 'b' },
        ],
        coverUploadedImageId: 'img-2',
      });
      attach.flush({ success: true, message: 'OK', data: eventDto({ totalPhotos: 3 }) });

      expect(cmp.staged()).toHaveLength(0);
      expect(cmp.uploading()).toBe(false);
      expect(service.getById('arangetram-1')!.totalPhotos).toBe(3);
      expect(toastr.success).toHaveBeenCalled();
    });

    it('keeps failed files staged for a retry and shows the API reason', () => {
      TestBed.inject(EventService);
      http.expectOne(`${BASE}/events`).flush({ success: true, message: 'OK', data: [eventDto()] });
      const fixture = TestBed.createComponent(GalleryUploadComponent);
      fixture.componentRef.setInput('eventId', 'arangetram-1');
      const cmp = fixture.componentInstance as unknown as {
        staged: () => { status: string }[];
        uploadAll(): void;
        onBrowse(e: unknown): void;
      };
      cmp.onBrowse({ target: { files: [new File(['a'], 'a.jpg', { type: 'image/jpeg' })], value: '' } });
      cmp.uploadAll();
      http
        .expectOne(`${BASE}/images/upload-variants`)
        .flush({ success: false, message: 'The file is not a readable image' }, { status: 400, statusText: 'Bad Request' });

      http.expectNone(`${BASE}/events/arangetram-1/photos`);
      expect(cmp.staged().map((f) => f.status)).toEqual(['ready']);
      expect(toastr.error).toHaveBeenCalledWith(expect.stringContaining('The file is not a readable image.'));
    });
  });

  describe('GalleryUploadComponent: current gallery', () => {
    const twoPhotos = () =>
      eventDto({
        totalPhotos: 2,
        photos: [
          { id: 'p1', eventId: 'arangetram-1', imageUrl: '/o1.jpg', displayUrl: null, thumbnailUrl: '/t1.jpg', caption: 'One', sortOrder: 0 },
          { id: 'p2', eventId: 'arangetram-1', imageUrl: '/o2.jpg', displayUrl: null, thumbnailUrl: '/t2.jpg', caption: 'Two', sortOrder: 1 },
        ],
      });
    type Cmp = {
      galleryPhotos: () => { id: string }[];
      orderChanged: () => boolean;
      reorderGallery(e: { previousIndex: number; currentIndex: number }): void;
      makeCover(i: number): void;
      saveOrder(): void;
      removePhoto(photo: { id: string; caption?: string }, i: number): void;
    };
    const setup = () => {
      TestBed.inject(EventService);
      http.expectOne(`${BASE}/events`).flush({ success: true, message: 'OK', data: [twoPhotos()] });
      const fixture = TestBed.createComponent(GalleryUploadComponent);
      fixture.componentRef.setInput('eventId', 'arangetram-1');
      return fixture.componentInstance as unknown as Cmp;
    };

    it('keeps a dragged order as a draft until Save, then sends every photo id in order', () => {
      const cmp = setup();
      cmp.reorderGallery({ previousIndex: 1, currentIndex: 0 });
      expect(cmp.orderChanged()).toBe(true);
      expect(cmp.galleryPhotos().map((p) => p.id)).toEqual(['p2', 'p1']);
      // Dragging back to the saved order clears the draft.
      cmp.reorderGallery({ previousIndex: 1, currentIndex: 0 });
      expect(cmp.orderChanged()).toBe(false);

      cmp.makeCover(1);
      cmp.saveOrder();
      const req = http.expectOne({ method: 'PUT', url: `${BASE}/events/arangetram-1/photos/order` });
      expect(req.request.body).toEqual({ photoIds: ['p2', 'p1'] });
      const saved = twoPhotos();
      saved.photos = [{ ...saved.photos[1], sortOrder: 0 }, { ...saved.photos[0], sortOrder: 1 }];
      req.flush({ success: true, message: 'OK', data: saved });
      expect(cmp.orderChanged()).toBe(false);
      expect(cmp.galleryPhotos().map((p) => p.id)).toEqual(['p2', 'p1']);
    });

    it('asks for confirmation before removing a photo, and does nothing when cancelled', () => {
      const cmp = setup();
      confirm.ask.mockReturnValueOnce(of(false));
      cmp.removePhoto({ id: 'p2', caption: 'Two' }, 1);
      expect(confirm.ask).toHaveBeenCalledWith(expect.objectContaining({ danger: true, title: 'Remove this photo?' }));
      http.expectNone({ method: 'DELETE' });

      cmp.removePhoto({ id: 'p2', caption: 'Two' }, 1);
      const req = http.expectOne({ method: 'DELETE', url: `${BASE}/events/arangetram-1/photos/p2` });
      const after = twoPhotos();
      after.photos = [after.photos[0]];
      after.totalPhotos = 1;
      req.flush({ success: true, message: 'OK', data: after });
      expect(cmp.galleryPhotos().map((p) => p.id)).toEqual(['p1']);
      expect(toastr.success).toHaveBeenCalledWith('Photo removed from the gallery.');
    });
  });
});
