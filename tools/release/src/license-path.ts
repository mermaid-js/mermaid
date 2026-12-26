import { relative, sep } from 'node:path';

/** License notices and the lists of required credits and allowed folders use forward slashes. */
export function licensePath(from: string, to: string): string {
  return relative(from, to).split(sep).join('/');
}
