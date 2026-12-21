import { Injectable } from '@angular/core';

import { APP_CONFIG } from '../configs/app.config.constants';

export interface FileValidation {
  valid: boolean;
  reason?: string;
}

/**
 * Client-side helpers for image uploads: checks type and size before sending, and makes
 * local object-URL previews for the staging grid. The upload itself is
 * ImagesApi.uploadVariants (POST /images/upload-variants).
 */
@Injectable({ providedIn: 'root' })
export class ImageUploadService {
  validate(file: File): FileValidation {
    const { acceptedImageTypes, maxUploadSizeMb } = APP_CONFIG.gallery;
    if (!(acceptedImageTypes as readonly string[]).includes(file.type)) {
      return { valid: false, reason: `${file.name}: unsupported format` };
    }
    if (file.size > maxUploadSizeMb * 1024 * 1024) {
      return { valid: false, reason: `${file.name}: exceeds ${maxUploadSizeMb}MB` };
    }
    return { valid: true };
  }

  /** Create a revocable local preview URL for a selected file. */
  createPreview(file: File): string {
    return URL.createObjectURL(file);
  }

  revokePreview(url: string): void {
    if (url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }
}
