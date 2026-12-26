type RawGlob = (
  path: string,
  options: { query: '?raw'; import: 'default'; eager: true }
) => Readonly<Record<string, string>>;

const sources = (import.meta as ImportMeta & { glob: RawGlob }).glob(
  '../../../e2e/diagrams/zenuml/nightly-check/*.mmd',
  { query: '?raw', import: 'default', eager: true }
);

/** A public nightly sample exercises both unit assertions and the browser fixture runner. */
export function nightlyFixture(name: string): string {
  const path = `../../../e2e/diagrams/zenuml/nightly-check/${name}.mmd`;
  const source = sources[path];
  if (source === undefined) throw new Error(`Missing ZenUML fixture ${path}`);
  return source;
}
