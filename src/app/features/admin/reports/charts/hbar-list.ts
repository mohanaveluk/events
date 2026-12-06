import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { SERIES_COLORS } from './chart-scale';

export interface HBarItem {
  label: string;
  value: number;
  /** Printed value (money, counts…). */
  display: string;
  /** Smaller text under the label. */
  note?: string;
  link?: unknown[];
}

/**
 * A ranked list as horizontal bars, each labelled with its name and value (so the bar
 * never carries the number alone). Bars scale to the largest value; negatives show empty.
 */
@Component({
  selector: 'app-hbar-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  styleUrl: './charts.scss',
  styles: `
    ol {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 10px;
    }
    li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 2px 12px;
      font-size: 0.86rem;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--viz-ink);
    }
    a.name:hover {
      text-decoration: underline;
    }
    .name small {
      color: var(--brand-muted);
      margin-left: 6px;
    }
    .value {
      font-variant-numeric: tabular-nums;
      font-weight: 500;
    }
    .track {
      grid-column: 1 / -1;
      height: 8px;
      border-radius: 0 4px 4px 0;
      background: #f6f2e9;
      overflow: hidden;
    }
    .fill {
      height: 100%;
      border-radius: 0 4px 4px 0;
    }
  `,
  template: `
    @if (!items().length) {
      <p class="empty">{{ empty() }}</p>
    } @else {
      <ol [attr.aria-label]="caption()">
        @for (it of items(); track it.label) {
          <li>
            @if (it.link) {
              <a class="name" [routerLink]="it.link">{{ it.label }}@if (it.note) {<small>{{ it.note }}</small>}</a>
            } @else {
              <span class="name">{{ it.label }}@if (it.note) {<small>{{ it.note }}</small>}</span>
            }
            <span class="value">{{ it.display }}</span>
            <div class="track" aria-hidden="true">
              <div class="fill" [style.width.%]="share(it.value)" [style.background]="color()"></div>
            </div>
          </li>
        }
      </ol>
    }
  `,
})
export class HBarListComponent {
  readonly items = input.required<HBarItem[]>();
  readonly caption = input('');
  readonly empty = input('Nothing to show for this period.');
  readonly color = input<string>(SERIES_COLORS[0]);

  private readonly max = computed(() => Math.max(0, ...this.items().map((i) => i.value)));

  protected share(v: number): number {
    const max = this.max();
    return max > 0 && v > 0 ? Math.max(1, (v / max) * 100) : 0;
  }
}
