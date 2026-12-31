type RawGlob = (
  pattern: string,
  options: { query: '?raw'; import: 'default'; eager: true }
) => Readonly<Record<string, string>>;

const SOURCES = (import.meta as ImportMeta & { glob: RawGlob }).glob(
  '../../../e2e/diagrams/bowtie/**/*.mmd',
  { query: '?raw', import: 'default', eager: true }
);

const FILES = {
  notification: 'pr-check/notification.mmd',
  independent: 'nightly-check/independent-paths.mmd',
  labels: 'nightly-check/label-syntax.mmd',
  labelsCompat: 'nightly-check/label-syntax-compat.mmd',
  wideTitle: 'nightly-check/wide-inline-title.mmd',
} as const;

export function bowtieFixture(name: keyof typeof FILES = 'notification'): string {
  const path = `../../../e2e/diagrams/bowtie/${FILES[name]}`;
  const source = SOURCES[path];
  if (source === undefined) throw new Error(`Missing Bowtie fixture ${path}`);
  return source;
}
