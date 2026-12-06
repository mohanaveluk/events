import { afterNextRender, DestroyRef, ElementRef, inject, signal } from '@angular/core';

/** The host element's width as a signal, kept current with a ResizeObserver. */
export function hostWidth() {
  const host = inject(ElementRef<HTMLElement>);
  const width = signal(0);
  const destroyRef = inject(DestroyRef);
  afterNextRender(() => {
    const el = host.nativeElement as HTMLElement;
    width.set(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => width.set(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    destroyRef.onDestroy(() => ro.disconnect());
  });
  return width;
}
