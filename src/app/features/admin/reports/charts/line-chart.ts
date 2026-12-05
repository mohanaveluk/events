import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

import { hostWidth } from './chart-width';
import { SERIES_COLORS, labelStride, niceScale, showLabel, spreadLabels } from './chart-scale';

export interface ChartSeries {
  name: string;
  values: number[];
}

const PAD = { top: 12, bottom: 26, left: 56 };

/**
 * Lines over ordered categories (months), one axis from zero, a crosshair tooltip on
 * hover or arrow keys, a legend and end labels for several series, and a table view.
 */
@Component({
  selector: 'app-line-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './charts.scss',
  template: `
    @if (showTable()) {
      <table class="viz-table">
        <caption>{{ caption() }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ categoryHeader() }}</th>
            @for (s of series(); track s.name) {
              <th scope="col">{{ s.name }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (l of labels(); track $index; let i = $index) {
            <tr>
              <th scope="row">{{ l }}</th>
              @for (s of series(); track s.name) {
                <td>{{ format()(s.values[i]) }}</td>
              }
            </tr>
          }
        </tbody>
      </table>
    } @else if (!labels().length) {
      <p class="empty">Nothing to show for this period.</p>
    } @else {
      @if (series().length > 1) {
        <ul class="legend">
          @for (s of series(); track s.name; let k = $index) {
            <li><i [style.background]="color(k)"></i>{{ s.name }}</li>
          }
        </ul>
      }
      @if (width() > 0) {
        <svg
          [attr.width]="width()"
          [attr.height]="height()"
          role="img"
          tabindex="0"
          [attr.aria-label]="caption() + '. Use the arrow keys to read each value, or switch to the table.'"
          (mousemove)="onMove($event)"
          (mouseleave)="hover.set(null)"
          (blur)="hover.set(null)"
          (keydown)="onKey($event)"
        >
          <g class="grid">
            @for (t of scale().ticks; track t) {
              <line [attr.x1]="left" [attr.x2]="plotRight()" [attr.y1]="y(t)" [attr.y2]="y(t)" />
              <text class="tick" [attr.x]="left - 8" [attr.y]="y(t) + 4" text-anchor="end">{{ axisFormat()(t) }}</text>
            }
          </g>
          <line class="baseline" [attr.x1]="left" [attr.x2]="plotRight()" [attr.y1]="y(0)" [attr.y2]="y(0)" />
          @for (l of axisLabels(); track $index; let i = $index) {
            @if (showLabel(i, labels().length, stride())) {
              <text class="tick" [attr.x]="x(i)" [attr.y]="height() - 6" text-anchor="middle">{{ l }}</text>
            }
          }
          @for (s of series(); track s.name; let k = $index) {
            @if (area() && series().length === 1) {
              <path [attr.d]="areaPath(s.values)" [attr.fill]="color(k)" fill-opacity="0.1" />
            }
            <path [attr.d]="linePath(s.values)" fill="none" [attr.stroke]="color(k)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
            @if (labels().length === 1) {
              <circle class="marker" [attr.cx]="x(0)" [attr.cy]="y(s.values[0])" r="4.5" [attr.fill]="color(k)" />
            }
          }
          @if (series().length > 1) {
            @for (s of series(); track s.name; let k = $index) {
              <text class="direct-label" [attr.x]="plotRight() + 8" [attr.y]="endLabelY()[k] + 4">{{ s.name }}</text>
            }
          }
          @if (hover(); as i) {
            <line class="crosshair" [attr.x1]="x(i - 1)" [attr.x2]="x(i - 1)" [attr.y1]="top" [attr.y2]="height() - bottom" />
            @for (s of series(); track s.name; let k = $index) {
              <circle class="marker" [attr.cx]="x(i - 1)" [attr.cy]="y(s.values[i - 1])" r="4.5" [attr.fill]="color(k)" />
            }
          }
        </svg>
        @if (hover(); as i) {
          <div class="tip" [style.left.px]="tipLeft(i - 1)" [style.top.px]="series().length > 1 ? 34 : 4" role="status">
            <strong>{{ labels()[i - 1] }}</strong>
            @for (s of series(); track s.name; let k = $index) {
              <div><i [style.background]="color(k)"></i><span>{{ s.name }}</span><span>{{ format()(s.values[i - 1]) }}</span></div>
            }
          </div>
        }
      }
    }
  `,
})
export class LineChartComponent {
  /** Full category names (tooltip and table). */
  readonly labels = input.required<string[]>();
  /** Short names for the axis (default: the full ones). */
  readonly shortLabels = input<string[] | null>(null);
  readonly series = input.required<ChartSeries[]>();
  readonly format = input<(n: number) => string>((n) => n.toFixed(2));
  readonly axisFormat = input<(n: number) => string>((n) => String(n));
  readonly caption = input('');
  readonly categoryHeader = input('Period');
  readonly height = input(220);
  readonly area = input(false);
  readonly showTable = input(false);

  protected readonly width = hostWidth();
  /** 1-based so 0 is never a hovered index that reads as false. */
  protected readonly hover = signal<number | null>(null);

  protected readonly left = PAD.left;
  protected readonly top = PAD.top;
  protected readonly bottom = PAD.bottom;

  protected readonly axisLabels = computed(() => this.shortLabels() ?? this.labels());
  protected readonly scale = computed(() => niceScale(this.series().flatMap((s) => s.values)));
  /** Room on the right for end labels when there are several series. */
  protected readonly plotRight = computed(() => this.width() - (this.series().length > 1 ? 92 : 12));
  private readonly plotWidth = computed(() => Math.max(10, this.plotRight() - PAD.left));
  protected readonly stride = computed(() => labelStride(this.labels().length, this.plotWidth()));

  protected readonly endLabelY = computed(() => {
    const last = this.labels().length - 1;
    return spreadLabels(
      this.series().map((s) => this.y(s.values[last] ?? 0)),
      14,
      PAD.top,
      this.height() - PAD.bottom,
    );
  });

  protected readonly showLabel = showLabel;

  protected color(k: number): string {
    return SERIES_COLORS[k % SERIES_COLORS.length];
  }

  protected x(i: number): number {
    const n = this.labels().length;
    return n <= 1 ? PAD.left + this.plotWidth() / 2 : PAD.left + (i * this.plotWidth()) / (n - 1);
  }

  protected y(v: number): number {
    const { min, max } = this.scale();
    const h = this.height() - PAD.top - PAD.bottom;
    return PAD.top + ((max - v) / (max - min)) * h;
  }

  protected linePath(values: number[]): string {
    return values.map((v, i) => `${i ? 'L' : 'M'}${this.x(i).toFixed(1)},${this.y(v).toFixed(1)}`).join('');
  }

  protected areaPath(values: number[]): string {
    if (!values.length) return '';
    const base = this.y(0).toFixed(1);
    return `${this.linePath(values)}L${this.x(values.length - 1).toFixed(1)},${base}L${this.x(0).toFixed(1)},${base}Z`;
  }

  protected tipLeft(i: number): number {
    const x = this.x(i);
    return x > this.width() - 170 ? x - 162 : x + 12;
  }

  protected onMove(event: MouseEvent): void {
    const svg = event.currentTarget as SVGElement;
    const px = event.clientX - svg.getBoundingClientRect().left;
    const n = this.labels().length;
    const i = n <= 1 ? 0 : Math.round(((px - PAD.left) / this.plotWidth()) * (n - 1));
    this.hover.set(Math.min(n - 1, Math.max(0, i)) + 1);
  }

  protected onKey(event: KeyboardEvent): void {
    const n = this.labels().length;
    const cur = (this.hover() ?? 0) - 1;
    if (event.key === 'ArrowRight') this.hover.set(Math.min(n - 1, cur + 1) + 1);
    else if (event.key === 'ArrowLeft') this.hover.set(Math.max(0, cur < 0 ? n - 1 : cur - 1) + 1);
    else if (event.key === 'Escape') this.hover.set(null);
    else return;
    event.preventDefault();
  }
}
