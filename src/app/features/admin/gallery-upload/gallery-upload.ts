import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { v4 as uuid } from 'uuid';
import { ToastrService } from 'ngx-toastr';
import { catchError, EMPTY, from, mergeMap, tap } from 'rxjs';

import { EventService } from '../../../core/services/event.service';
import { ImageUploadService } from '../../../core/services/image-upload.service';
import { ImagesApi } from '../../../core/api/catalog.api';
import { EventPhoto } from '../../../core/models/event.model';
import { GalleryService } from '../../../core/services/gallery.service';
import { ConfirmService } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { APP_CONFIG } from '../../../core/configs/app.config.constants';
import { DayjsDatePipe } from '../../../shared/pipes/dayjs-date.pipe';

interface StagedFile {
  id: string;
  file: File;
  previewUrl: string;
  progress: number;
  status: 'ready' | 'uploading' | 'done' | 'error';
  isCover: boolean;
  /** Set once the API has stored the image (POST /images/upload-variants). */
  uploadedImageId?: string;
  error?: string;
}

/** Files sent to the API at the same time. */
const PARALLEL_UPLOADS = 3;

@Component({
  selector: 'app-gallery-upload',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DragDropModule, DayjsDatePipe],
  templateUrl: './gallery-upload.html',
  styleUrl: './gallery-upload.scss',
})
export class GalleryUploadComponent {
  private readonly eventService = inject(EventService);
  /** First load from the API still running / failed. */
  protected readonly loading = this.eventService.loading;
  protected readonly loadError = this.eventService.error;
  private readonly uploadService = inject(ImageUploadService);
  private readonly imagesApi = inject(ImagesApi);
  private readonly gallery = inject(GalleryService);
  private readonly confirm = inject(ConfirmService);
  private readonly toastr = inject(ToastrService);

  /** Bound from the `:eventId` route param. */
  readonly eventId = input.required<string>();

  protected readonly accept = APP_CONFIG.gallery.acceptedImageTypes.join(',');
  protected readonly event = computed(() => this.eventService.getById(this.eventId()));

  protected readonly staged = signal<StagedFile[]>([]);
  protected readonly dragOver = signal(false);
  protected readonly uploading = signal(false);

  // ---- Current gallery (manage) ----
  /** Unsaved drag-and-drop order; null when the gallery shows the saved order. */
  private readonly draftOrder = signal<EventPhoto[] | null>(null);
  protected readonly galleryPhotos = computed(() => this.draftOrder() ?? this.event()?.photos ?? []);
  protected readonly orderChanged = computed(() => this.draftOrder() !== null);
  /** A gallery save or removal is in flight. */
  protected readonly galleryBusy = signal(false);
  /** The admin picked the cover themself (otherwise the first file is only the cover of an empty gallery). */
  private readonly coverChosen = signal(false);

  protected readonly canUpload = computed(
    () => this.staged().some((f) => f.status === 'ready' || f.status === 'done') && !this.uploading(),
  );

  // ---- Drag & drop / file selection ----
  onDragOver(e: DragEvent): void {
    e.preventDefault();
    this.dragOver.set(true);
  }

  onDragLeave(e: DragEvent): void {
    e.preventDefault();
    this.dragOver.set(false);
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragOver.set(false);
    if (e.dataTransfer?.files) {
      this.addFiles(e.dataTransfer.files);
    }
  }

  onBrowse(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (input.files) {
      this.addFiles(input.files);
      input.value = '';
    }
  }

  private addFiles(fileList: FileList): void {
    const next: StagedFile[] = [];
    for (const file of Array.from(fileList)) {
      const check = this.uploadService.validate(file);
      if (!check.valid) {
        this.toastr.error(check.reason ?? 'Invalid file');
        continue;
      }
      next.push({
        id: uuid(),
        file,
        previewUrl: this.uploadService.createPreview(file),
        progress: 0,
        status: 'ready',
        isCover: false,
      });
    }
    if (next.length) {
      this.staged.update((list) => {
        const merged = [...list, ...next];
        if (!merged.some((f) => f.isCover)) merged[0].isCover = true;
        return merged;
      });
    }
  }

  // ---- Staging management ----
  remove(id: string): void {
    this.staged.update((list) => {
      const target = list.find((f) => f.id === id);
      if (target) this.uploadService.revokePreview(target.previewUrl);
      const rest = list.filter((f) => f.id !== id);
      if (rest.length && !rest.some((f) => f.isCover)) rest[0].isCover = true;
      return rest;
    });
  }

  setCover(id: string): void {
    this.coverChosen.set(true);
    this.staged.update((list) => list.map((f) => ({ ...f, isCover: f.id === id })));
  }

  reorder(event: CdkDragDrop<StagedFile[]>): void {
    this.staged.update((list) => {
      const copy = [...list];
      moveItemInArray(copy, event.previousIndex, event.currentIndex);
      return copy;
    });
  }

  clearAll(): void {
    this.staged().forEach((f) => this.uploadService.revokePreview(f.previewUrl));
    this.staged.set([]);
    this.coverChosen.set(false);
  }

  // ---- Upload ----
  /**
   * Sends every staged file to the API (a few at a time), which stores original / display /
   * thumbnail sizes under events/gallery/<event id>/ in the bucket; then adds the stored
   * images to the event's gallery in staged order.
   */
  uploadAll(): void {
    const files = this.staged().filter((f) => f.status === 'ready');
    // "done" files are stored already; they are left over when adding them to the gallery failed.
    const awaitingGallery = this.staged().some((f) => f.status === 'done');
    if ((!files.length && !awaitingGallery) || this.uploading()) return;
    const eventId = this.eventId();
    this.uploading.set(true);
    if (!files.length) {
      this.finish();
      return;
    }

    from(files)
      .pipe(
        mergeMap((item) => {
          this.patch(item.id, { status: 'uploading', progress: 0, error: undefined });
          return this.imagesApi.uploadVariants(item.file, 'gallery', eventId).pipe(
            tap(({ progress, result }) => {
              this.patch(item.id, result ? { progress, status: 'done', uploadedImageId: result.id } : { progress });
            }),
            catchError((err: unknown) => {
              this.patch(item.id, { status: 'error', progress: 0, error: errorMessage(err) });
              return EMPTY;
            }),
          );
        }, PARALLEL_UPLOADS),
      )
      .subscribe({ complete: () => this.finish() });
  }

  /** Adds the uploaded files to the gallery; failed files stay staged so they can be retried. */
  private finish(): void {
    const eventId = this.eventId();
    const staged = this.staged();
    const done = staged.filter((f) => f.status === 'done' && f.uploadedImageId);
    const failed = staged.filter((f) => f.status === 'error');

    const reportFailures = () => {
      if (!failed.length) return;
      const reasons = [...new Set(failed.map((f) => f.error))].join(' ');
      this.toastr.error(`${failed.length} photo(s) could not be uploaded. ${reasons}`.trim());
      // Back to "ready" so Upload retries them.
      this.staged.update((list) => list.map((f) => (f.status === 'error' ? { ...f, status: 'ready' } : f)));
    };

    if (!done.length) {
      this.uploading.set(false);
      reportFailures();
      return;
    }

    // Staged order is gallery order. The staged cover becomes the event cover when the admin
    // chose it, or when the gallery is still empty.
    const cover = done.find((f) => f.isCover);
    const makeCover = cover && (this.coverChosen() || !this.event()?.photos.length);
    const photos = done.map((f) => ({
      uploadedImageId: f.uploadedImageId!,
      caption: f.file.name.replace(/\.[^.]+$/, '').slice(0, 200),
    }));

    this.eventService.addPhotos(eventId, photos, makeCover ? cover.uploadedImageId : undefined).subscribe({
      next: (event) => {
        done.forEach((f) => this.uploadService.revokePreview(f.previewUrl));
        this.staged.update((list) => {
          const rest = list.filter((f) => f.status !== 'done');
          if (rest.length && !rest.some((f) => f.isCover)) rest[0] = { ...rest[0], isCover: true };
          return rest;
        });
        if (!this.staged().length) this.coverChosen.set(false);
        this.uploading.set(false);
        this.toastr.success(`${photos.length} photo(s) added to “${event.title}”.`);
        reportFailures();
      },
      error: () => {
        // The files are stored; only attaching them failed. Leave them staged as "done".
        this.uploading.set(false);
        this.toastr.error('The photos were uploaded but could not be added to the gallery. Please try again.');
      },
    });
  }

  // ---- Current gallery: view, order, remove ----

  /** Opens the photo in the same viewer visitors get on the event page. */
  viewPhoto(index: number): void {
    this.gallery.open(
      this.galleryPhotos().map((p) => ({ src: p.imageUrl, thumb: p.thumbnailUrl, caption: p.caption })),
      index,
    );
  }

  reorderGallery(e: CdkDragDrop<EventPhoto[]>): void {
    if (e.previousIndex === e.currentIndex) return;
    const next = [...this.galleryPhotos()];
    moveItemInArray(next, e.previousIndex, e.currentIndex);
    const saved = this.event()?.photos ?? [];
    // Dragged back to the saved order: nothing to save.
    this.draftOrder.set(next.every((p, i) => p.id === saved[i]?.id) ? null : next);
  }

  /** Moves a photo to the front, making it the event cover (saved with the rest of the order). */
  makeCover(index: number): void {
    if (index === 0) return;
    const next = [...this.galleryPhotos()];
    moveItemInArray(next, index, 0);
    this.draftOrder.set(next);
  }

  discardOrder(): void {
    this.draftOrder.set(null);
  }

  saveOrder(): void {
    const order = this.draftOrder();
    if (!order || this.galleryBusy()) return;
    this.galleryBusy.set(true);
    this.eventService.reorderPhotos(this.eventId(), order.map((p) => p.id)).subscribe({
      next: () => {
        this.draftOrder.set(null);
        this.galleryBusy.set(false);
        this.toastr.success('Gallery order saved.');
      },
      error: () => this.galleryBusy.set(false),
    });
  }

  /** Asks first; then hides the photo from the gallery (soft delete; the uploaded file is kept). */
  removePhoto(photo: EventPhoto, index: number): void {
    if (this.galleryBusy()) return;
    const label = photo.caption ? `“${photo.caption}”` : `photo ${index + 1}`;
    this.confirm
      .ask({
        title: 'Remove this photo?',
        message:
          `${label} will no longer appear in the gallery${index === 0 ? ', and the next photo becomes the cover' : ''}. ` +
          'The uploaded file is kept and the removal is recorded in the audit log.',
        confirmText: 'Remove photo',
        danger: true,
        icon: 'delete_outline',
      })
      .subscribe((ok) => {
        if (!ok) return;
        this.galleryBusy.set(true);
        this.eventService.removePhoto(this.eventId(), photo.id).subscribe({
          next: () => {
            // Keep an unsaved order, minus the removed photo.
            this.draftOrder.update((order) => order?.filter((p) => p.id !== photo.id) ?? null);
            this.galleryBusy.set(false);
            this.toastr.success('Photo removed from the gallery.');
          },
          error: () => this.galleryBusy.set(false),
        });
      });
  }

  private patch(id: string, changes: Partial<StagedFile>): void {
    this.staged.update((list) => list.map((f) => (f.id === id ? { ...f, ...changes } : f)));
  }
}

/** The API's message for a failed upload (validation, size, missing event...). */
function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 413) return 'A file is larger than the upload limit.';
    if (err.status === 0) return 'The server could not be reached.';
    const message = (err.error as { message?: string } | null)?.message;
    if (message) return message.endsWith('.') ? message : `${message}.`;
  }
  return 'Upload failed.';
}
