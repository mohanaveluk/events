import { HttpErrorResponse, HttpResponse } from '@angular/common/http';

import { describeHttpError } from './api.models';

/**
 * The file name from a Content-Disposition header: the exact UTF-8 name when given
 * (`filename*=UTF-8''…`), else the plain one.
 */
export function fileNameOf(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1].trim());
    } catch {
      // fall through to the plain name
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1].trim() : fallback;
}

/** Saves a downloaded file through the browser (the API is authenticated, so no plain link). */
export function saveFile(res: HttpResponse<Blob>, fallbackName: string): void {
  if (!res.body) return;
  const url = URL.createObjectURL(res.body);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileNameOf(res.headers.get('Content-Disposition'), fallbackName);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Opens a downloaded PDF in a new tab (for printing); falls back to saving it if pop-ups are blocked. */
export function openFile(res: HttpResponse<Blob>, fallbackName: string): void {
  if (!res.body) return;
  const url = URL.createObjectURL(res.body);
  const win = window.open(url, '_blank', 'noopener');
  if (!win) {
    URL.revokeObjectURL(url);
    saveFile(res, fallbackName);
    return;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Errors of file requests arrive as a Blob; this reads the API's JSON message out of it. */
export async function describeBlobError(err: unknown): Promise<string> {
  if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
    try {
      const body = JSON.parse(await err.error.text());
      return describeHttpError(new HttpErrorResponse({ error: body, status: err.status, statusText: err.statusText })).message;
    } catch {
      // not JSON
    }
  }
  return describeHttpError(err).message;
}

/** 1536 -> '1.5 KB'. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
