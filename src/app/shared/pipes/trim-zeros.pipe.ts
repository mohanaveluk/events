import { Pipe, PipeTransform } from '@angular/core';

/** A stored decimal without padding zeros, for display: "6.5000" -> "6.5", "120.000" -> "120". */
export function trimZeros(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  return value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
}

/** For rates and quantities only: money keeps its two decimals (use `money`). */
@Pipe({ name: 'trimZeros' })
export class TrimZerosPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return trimZeros(value);
  }
}
