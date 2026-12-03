/**
 * D863: under vitest, `mermaid-v12` and `mermaid-parser-v12` (and their subpaths), imported from
 * `packages/conformance`, resolve to a module that throws on import. The conformance specs read
 * v12's results from the capture; only the capture command and the commands in
 * `packages/conformance/src/cli/`, run by tsx outside vitest, load the real packages. Type-only
 * imports are erased before resolution, so they are unaffected. `packages/bench` keeps its own v12
 * builds, which it serves from disk, not through this resolver.
 */
import type { Plugin } from 'vitest/config';

/** A specifier of v12's packages: the package or a subpath of it. */
const V12 = /^mermaid-(?:parser-)?v12(?:\/|$)/;

/** The conformance package's folder, in an importer's path on any platform. */
const CONFORMANCE = /[\\/]packages[\\/]conformance[\\/]/;

const BLOCKED = '\0no-live-v12:';

/** The error a blocked import throws, naming `specifier`. */
const noLiveV12Message = (specifier: string): string =>
  `mermaid@12 is not loaded under vitest (D863): "${specifier}" was imported. A spec reads ` +
  "v12's results from the capture (captured/v12/<type>.jsonl); to change them, run " +
  '`pnpm capture:v12 <type>` in packages/conformance.';

export function noLiveV12(): Plugin {
  return {
    name: 'mermaid:no-live-v12',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!V12.test(source) || importer === undefined || !CONFORMANCE.test(importer)) return null;
      // Encoded, so no other plugin takes the id by its extension (`package.json` as JSON).
      return BLOCKED + encodeURIComponent(source).replaceAll('.', '%2E');
    },
    load(id) {
      if (!id.startsWith(BLOCKED)) return null;
      const message = noLiveV12Message(decodeURIComponent(id.slice(BLOCKED.length)));
      return `throw new Error(${JSON.stringify(message)});\nexport {};\n`;
    },
  };
}
