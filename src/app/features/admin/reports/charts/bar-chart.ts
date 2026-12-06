import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

import { hostWidth } from './chart-width';
import { SERIES_COLORS, labelStride, niceScale, showLabel } from './chart-scale';

const PAD = { top: 18, bottom: 26, left: 56, right: 12 };

/**
 * The SVG path of a bar from `y0` (the zero line) to `y1`, with the far end rounded
 * (`r`, shrunk for short bars) and the baseline end square. Exported for tests.
 */
export function barPath(x: number, w: number, y0: number, y1: number, r = 4): string {
  const h = Math.abs(y1 - y0);
  if (h === 0) return '';
  const rr = Math.min(r, h, w / 2);
  const dir = y1 < y0 ? 1 : -1; // 1: grows up
  const end = y1 + dir * rr;
  const f = (n: number) => n.toFixed(1);
  return [
    `M${f(x)},${f(y0)}`,
    `L${f(x)},${f(end)}`,
    `Q${f(x)},${f(y1)} ${f(x + rr)},${f(y1)}`,
    `L${f(x + w - rr)},${f(y1)}`,
    `Q${f(x + w)},${f(y1)} ${f(x + w)},${f(end)}`,
    `L${f(x + w)},${f(y0)}`,
    'Z',
  ].join('');
}

/** One series of vertical bars (years), a hover tooltip per bar, the last value labelled, and a table view. */
@Component({
  selector: 'app-bar-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './charts.scss',
  template: `
    @if (showTable()) {
      <table class="viz-table">
        <caption>{{ caption() }}</caption>
        <thead>
          <tr><th scope="col">{{ categoryHeader() }}</th><th scope="col">{{ seriesName() }}</th></tr>
        </thead>
        <tbody>
          @for (l of labels(); track $index; let i = $index) {
            <tr><th scope="row">{{ l }}</th><td>{{ format()(values()[i]) }}</td></tr>
          }
        </tbody>
      </table>
    } @else if (!labels().length) {
      <p class="empty">Nothing to show for this period.</p>
    } @else if (width() > 0) {
      <svg [attr.width]="width()" [attr.height]="height()" role="img" [attr.aria-label]="caption()" (mouseleave)="hover.set(null)">
        <g class="grid">
          @for (t of scale().ticks; track t) {
            <line [attr.x1]="left" [attr.x2]="width() - right" [attr.y1]="y(t)" [attr.y2]="y(t)" />
            <text class="tick" [attr.x]="left - 8" [attr.y]="y(t) + 4" text-anchor="end">{{ axisFormat()(t) }}</text>
          }
        </g>
        @for (v of values(); track $index; let i = $index) {
          <path [attr.d]="bar(i, v)" [attr.fill]="color()" [attr.fill-opacity]="hover() === null || hover() === i + 1 ? 1 : 0.55" />
          <!-- a hit target as tall as the plot, wider than the bar -->
          <rect
            [attr.x]="bandX(i)"
            [attr.y]="top"
            [attr.width]="band()"
            [attr.height]="height() - top - bottom"
            fill="transparent"
            tabindex="0"
            [attr.aria-label]="labels()[i] + ': ' + format()(v)"
            (mouseenter)="hover.set(i + 1)"
            (focus)="hover.set(i + 1)"
            (blur)="hover.set(null)"
          />
          @if (showLabel(i, values().length, stride())) {
            <text class="tick" [attr.x]="bandX(i) + band() / 2" [attr.y]="height() - 6" text-anchor="middle">{{ labels()[i] }}</text>
          }
        }
        <line class="baseline" [attr.x1]="left" [attr.x2]="width() - right" [attr.y1]="y(0)" [attr.y2]="y(0)" />
        @if (values().length && hover() === null) {
          @let last = values().length - 1;
          <text class="direct-label" [attr.x]="bandX(last) + band() / 2" [attr.y]="y(values()[last]) - 6" text-anchor="middle">
            {{ axisFormat()(values()[last]) }}
          </text>
        }
      </svg>
      @if (hover(); as h) {
        <div class="tip" [style.left.px]="tipLeft(h - 1)" style="top: 4px" role="status">
          <strong>{{ labels()[h - 1] }}</strong>
          <div><i [style.background]="color()"></i><span>{{ seriesName() }}</span><span>{{ format()(values()[h - 1]) }}</span></div>
        </div>
      }
    }
  `,
})
export class BarChartComponent {
  readonly labels = input.required<string[]>();
  readonly values = input.required<number[]>();
  readonly seriesName = input('Amount');
  readonly format = input<(n: number) => string>((n) => n.toFixed(2));
  readonly axisFormat = input<(n: number) => string>((n) => String(n));
  readonly caption = input('');
  readonly categoryHeader = input('Period');
  readonly height = input(220);
  readonly showTable = input(false);
  readonly color = input<string>(SERIES_COLORS[0]);

  protected readonly width = hostWidth();
  protected readonly hover = signal<number | null>(null);
  protected readonly left = PAD.left;
  protected readonly right = PAD.right;
  protected readonly top = PAD.top;
  protected readonly bottom = PAD.bottom;

  protected readonly scale = computed(() => niceScale(this.values()));
  protected readonly band = computed(() => Math.max(4, (this.width() - PAD.left - PAD.right) / Math.max(1, this.values().length)));
  protected readonly stride = computed(() => labelStride(this.values().length, this.width() - PAD.left - PAD.right));

  protected readonly showLabel = showLabel;

  protected bandX(i: number): number {
    return PAD.left + i * this.band();
  }

  protected y(v: number): number {
    const { min, max } = this.scale();
    return PAD.top + ((max - v) / (max - min)) * (this.height() - PAD.top - PAD.bottom);
  }

  /** Thin bars: at most 48px, with the gap between them at least 2px. */
  protected bar(i: number, v: number): string {
    const w = Math.min(48, this.band() * 0.6, this.band() - 2);
    return barPath(this.bandX(i) + (this.band() - w) / 2, w, this.y(0), this.y(v));
  }

  protected tipLeft(i: number): number {
    const x = this.bandX(i) + this.band() / 2;
    return x > this.width() - 170 ? x - 162 : x + 12;
  }
}
