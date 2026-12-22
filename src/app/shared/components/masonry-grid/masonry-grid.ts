import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

import { EventPhoto } from '../../../core/models/event.model';
import { GalleryService } from '../../../core/services/gallery.service';
import { LazyImgDirective } from '../../directives/lazy-img.directive';

/**
 * Photo gallery of 250x250 thumbnails (the size the API generates, so they are never stretched).
 * Reads left to right, row by row, in the event's sort order. Images lazy-load and open the
 * shared lightbox on click.
 */
@Component({
  selector: 'app-masonry-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LazyImgDirective],
  template: `
    <div class="masonry">
      @for (photo of photos(); track photo.id; let i = $index) {
        <button
          type="button"
          class="masonry__item"
          (click)="open(i)"
          [attr.aria-label]="photo.caption || 'View photo ' + (i + 1)"
        >
          <img appLazyImg [lazySrc]="photo.thumbnailUrl" [alt]="photo.caption || ''" width="250" height="250" />
          <span class="masonry__zoom">
            <span class="material-icons">zoom_in</span>
          </span>
          @if (photo.caption) {
            <span class="masonry__caption">{{ photo.caption }}</span>
          }
        </button>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .masonry {
        display: grid;
        grid-template-columns: repeat(auto-fill, 250px);
        justify-content: center;
        gap: 16px;
      }
      /* Phones: two squares per row, shrinking below 250px when they do not fit. */
      @media (max-width: 600px) {
        .masonry {
          grid-template-columns: repeat(2, minmax(0, 250px));
          gap: 10px;
        }
      }
      .masonry__item {
        position: relative;
        display: block;
        width: 100%;
        aspect-ratio: 1;
        margin: 0;
        padding: 0;
        border: none;
        border-radius: 14px;
        overflow: hidden;
        cursor: zoom-in;
        background: var(--brand-secondary);
        box-shadow: var(--brand-shadow);
      }
      .masonry__item img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        opacity: 1;
        transform: scale(1);
        transition: opacity 0.5s ease, transform 0.5s ease;
      }
      .masonry__item img.lazy-pending {
        opacity: 0;
      }
      .masonry__item:hover img {
        transform: scale(1.06);
      }
      .masonry__zoom {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        color: #fff;
        background: rgba(44, 36, 22, 0.28);
        opacity: 0;
        transition: opacity 0.3s ease;
      }
      .masonry__zoom .material-icons {
        font-size: 34px;
      }
      .masonry__item:hover .masonry__zoom {
        opacity: 1;
      }
      .masonry__caption {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        padding: 20px 12px 10px;
        font-size: 0.82rem;
        color: #fff;
        text-align: left;
        background: linear-gradient(transparent, rgba(0, 0, 0, 0.6));
        opacity: 0;
        transition: opacity 0.3s ease;
      }
      .masonry__item:hover .masonry__caption {
        opacity: 1;
      }
    `,
  ],
})
export class MasonryGridComponent {
  private readonly gallery = inject(GalleryService);

  readonly photos = input.required<EventPhoto[]>();

  open(index: number): void {
    this.gallery.open(
      this.photos().map((p) => ({ src: p.imageUrl, thumb: p.thumbnailUrl, caption: p.caption })),
      index,
    );
  }
}
