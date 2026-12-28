import { readFileSync } from 'node:fs';

const FILES = {
  notification: 'pr-check/notification.mmd',
  independent: 'nightly-check/independent-paths.mmd',
} as const;

export function bowtieFixture(name: keyof typeof FILES = 'notification'): string {
  return readFileSync(new URL(`../../../e2e/diagrams/bowtie/${FILES[name]}`, import.meta.url), 'utf8');
}
