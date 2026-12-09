/**
 * `treemap.valueFormat` (D409, amended by D900): the package's d3-format with two `$` forms on
 * top: `$0,0` is `$` and `,`; any other `$x` passes the full specifier `x` to d3 and prefixes `$`
 * (unlike v12's `renderer.ts:50-77`, which kept only `/\.\d+/` when a `$` specifier contained a
 * comma and dropped the format type). A specifier d3 rejects falls back to `,`.
 */
import { d3Format } from './d3-format.ts';

export { d3Format } from './d3-format.ts';

/** The `,` formatter, v12's default and fallback. */
const comma = d3Format(',')!;

const dollar =
  (f: (value: number) => string) =>
  (value: number): string =>
    '$' + f(value);

/**
 * The formatter for a `treemap.valueFormat` value. An empty or non-string value is `,`, as v12's
 * `config.valueFormat || ','` and its `try` gave. Where v12 threw while drawing (a `$` and a
 * rest d3 rejects, such as `$abc`), v13 falls back to `,` as for any other rejected specifier.
 */
export function treemapValueFormat(valueFormat: unknown): (value: number) => string {
  if (typeof valueFormat !== 'string' || valueFormat === '') return comma;
  if (valueFormat === '$0,0') return dollar(comma);
  if (valueFormat.startsWith('$')) {
    const rest = d3Format(valueFormat.slice(1));
    return rest ? dollar(rest) : comma;
  }
  return d3Format(valueFormat) ?? comma;
}
