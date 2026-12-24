import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';

import { APP_CONFIG } from '../../core/configs/app.config.constants';
import { CategoryService } from '../../core/services/category.service';

@Component({
  selector: 'app-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './header.html',
  styleUrl: './header.scss',
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'closeEvents(true)',
  },
})
export class HeaderComponent {
  private readonly categoryService = inject(CategoryService);

  protected readonly app = APP_CONFIG;
  protected readonly categories = this.categoryService.categories;
  protected readonly menuOpen = signal(false);
  protected readonly eventsOpen = signal(false);

  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** Underline "Events" while a category page is open. */
  protected readonly onEventPage = computed(() => {
    const slug = this.url().split(/[?#]/)[0].split('/')[1];
    return this.categories.some((c) => c.slug === slug);
  });

  toggleMenu(): void {
    this.menuOpen.update((v) => !v);
    if (!this.menuOpen()) this.eventsOpen.set(false);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
    this.eventsOpen.set(false);
  }

  toggleEvents(): void {
    this.eventsOpen.update((v) => !v);
  }

  /** Desktop only: open on hover. On phones the menu expands on tap instead. */
  hoverEvents(open: boolean): void {
    if (typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (min-width: 961px)').matches) {
      this.eventsOpen.set(open);
    }
  }

  closeEvents(returnFocus = false): void {
    if (!this.eventsOpen()) return;
    this.eventsOpen.set(false);
    if (returnFocus) this.host.nativeElement.querySelector<HTMLElement>('.nav__trigger')?.focus();
  }

  onDocumentClick(e: MouseEvent): void {
    const dropdown = this.host.nativeElement.querySelector('.nav__dropdown');
    if (dropdown && !dropdown.contains(e.target as Node)) this.eventsOpen.set(false);
  }
}
