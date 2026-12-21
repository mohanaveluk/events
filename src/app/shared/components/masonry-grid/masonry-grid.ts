import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';

import { EventPhoto } from '../../../core/models/event.model';
import { GalleryService } from '../../../core/services/gallery.service';
import { LazyImgDirective } from '../../directives/lazy-img.directive';

/** Column rules by viewport width: at most `max` columns, each at least `min` px wide. */
const LAYOUTS = [
  { maxViewport: 600, max: 2, min: 140, gap: 10 },
  { maxViewport: 900, max: 3, min: 180, gap: 16 },
  { maxViewport: Infinity, max: 4, min: 240, gap: 16 },
];

/**
 * Pinterest-style masonry gallery. Photos are dealt into the columns in turn (1, 2, 3, 4 across
 * the first row, then 5, 6...), so the gallery reads left to right in the event's sort order.
 * (CSS `columns` would fill each column top to bottom, which scrambles the order visually.)
 * Images lazy-load and open the shared lightbox on click.
 */
@Component({
  selector: 'app-masonry-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LazyImgDirective],
  template: `
    <div class="masonry" [style.gap.px]="layout().gap">
      @for (column of columns(); track $index) {
        <div class="masonry__col" [style.gap.px]="layout().gap">
          @for (item of column; track item.photo.id) {
            <button
              type="button"
              class="masonry__item"
              (click)="open(item.index)"
              [attr.aria-label]="item.photo.caption || 'View photo ' + (item.index + 1)"
            >
              <img appLazyImg [lazySrc]="item.photo.thumbnailUrl" [alt]="item.photo.caption || ''" />
              <span class="masonry__zoom">
                <span class="material-icons">zoom_in</span>
              </span>
              @if (item.photo.caption) {
                <span class="masonry__caption">{{ item.photo.caption }}</span>
              }
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .masonry {
        display: flex;
        align-items: flex-start;
      }
      .masonry__col {
        flex: 1 1 0;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }
      .masonry__item {
        position: relative;
        display: block;
        width: 100%;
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
        height: auto;
        min-height: 120px;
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

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly photos = input.required<EventPhoto[]>();

  private readonly width = signal(1200);
  private readonly viewport = signal(typeof window === 'undefined' ? 1200 : window.innerWidth);

  protected readonly layout = computed(() => LAYOUTS.find((l) => this.viewport() <= l.maxViewport)!);

  /** How many columns of at least `min` px fit, capped at `max`. */
  protected readonly columnCount = computed(() => {
    const { max, min, gap } = this.layout();
    return Math.max(1, Math.min(max, Math.floor((this.width() + gap) / (min + gap))));
  });

  /** Photos dealt into the columns in sort order, keeping each photo's index for the lightbox. */
  protected readonly columns = computed(() => {
    const cols: { photo: EventPhoto; index: number }[][] = Array.from({ length: this.columnCount() }, () => []);
    this.photos().forEach((photo, index) => cols[index % cols.length].push({ photo, index }));
    return cols;
  });

  constructor() {
    afterNextRender(() => {
      const el = this.host.nativeElement;
      const measure = () => {
        this.width.set(el.clientWidth || this.width());
        this.viewport.set(window.innerWidth);
      };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  open(index: number): void {
    this.gallery.open(
      this.photos().map((p) => ({ src: p.imageUrl, thumb: p.thumbnailUrl, caption: p.caption })),
      index,
    );
  }
}
