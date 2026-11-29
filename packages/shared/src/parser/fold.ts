/**
 * Folding (ADR-15, #670, D796): the data of an `id@{ view: collapsed }` statement, which state
 * diagrams use to fold a `mermaid` block and JSON diagrams to fold a subtree (#1527). Each type
 * reports a statement that does not pass in its own words.
 */
import { isYamlMap, parseYaml } from '@mermaid-js/core/preprocess';

/**
 * Whether `data`, the `@{ … }` of a statement as written, is closed and holds exactly
 * `view: collapsed`.
 */
export function isCollapsedView(data: string): boolean {
  if (!data.startsWith('@{') || !data.endsWith('}')) return false;
  const { value, diagnostics } = parseYaml(data.slice(1));
  return (
    !diagnostics.some((d) => d.severity === 'error') &&
    isYamlMap(value) &&
    Object.keys(value).length === 1 &&
    value.view === 'collapsed'
  );
}
