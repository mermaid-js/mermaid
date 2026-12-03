/**
 * `pnpm capture:v12 <type…>` (or `--all`): runs `mermaid@12` once per item of each type's
 * capture corpus (`sources.ts`) and writes `captured/v12/<type>.jsonl` (`format.ts`, D863).
 *
 * This command is the only code that loads `mermaid-v12` and `mermaid-parser-v12`; the specs
 * read its files through `reader.ts` (and `lexers.ts`). Before it writes a line it runs the
 * lexer oracles' self-check (`tokens-self-check.ts`) and stops if one case fails. It captures
 * each type in two time zones (`zones.ts`) and stops, writing nothing for the type, when a
 * result changes with the zone and is not captured under a `tz` setting. Run it when a spec
 * reports a stale capture, and say in the PR why the capture lines changed, as for a divergence
 * entry.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadOracle } from '../oracle.ts';
import { PARITY_SUITES } from '../registry.ts';
import { captureItems } from './capture.ts';
import { formatCapture, shareTokens } from './format.ts';
import { CAPTURED_V12_DIR } from './reader.ts';
import { checkModelCapturer } from './self-check.ts';
import { CAPTURE_TYPES, captureCorpus, modelCapture } from './sources.ts';
import { captureTokens } from './tokens-capturer.ts';
import { checkLexerOracles } from './tokens-self-check.ts';
import { captureInZones, ZONE_CHECK } from './zones.ts';

/** The `mermaid@12` the capture is taken from (D316). */
const V12_VERSION = '12.2.0';

const args = process.argv.slice(2);
const types = args.includes('--all') ? CAPTURE_TYPES : args;
const unknown = types.filter((t) => !CAPTURE_TYPES.includes(t));
if (types.length === 0 || unknown.length > 0) {
  process.stderr.write(
    (unknown.length > 0 ? `unknown type: ${unknown.join(', ')}\n` : '') +
      `usage: pnpm capture:v12 <type…> | --all\ntypes: ${CAPTURE_TYPES.join(', ')}\n`
  );
  process.exit(1);
}

const oracle = await loadOracle();
if (oracle.version !== V12_VERSION) {
  process.stderr.write(`mermaid-v12 is ${oracle.version}; the capture is of ${V12_VERSION}\n`);
  process.exit(1);
}
// The lexer oracles the `tokens` kind runs must still read v12 as they did (T2 #1608).
try {
  await checkLexerOracles();
} catch (error) {
  process.stderr.write(`the lexer oracles' self-check failed: ${String(error)}\n`);
  process.exit(1);
}
// The model capturer's adapters read v12's DBs right (`self-check.ts`), or nothing is written.
const failed = await checkModelCapturer(oracle);
if (failed.length > 0) {
  process.stderr.write(`the model capturer's self-check failed:\n${failed.join('\n')}\n`);
  process.exit(1);
}
const adapters = [...new Set(PARITY_SUITES.map((suite) => suite.adapter))];
mkdirSync(CAPTURED_V12_DIR, { recursive: true });
for (const type of types) {
  const started = performance.now();
  const { settings } = await modelCapture(type);
  const corpus = await captureCorpus(type);
  const { lines, dependent } = await captureInZones(ZONE_CHECK, () =>
    captureItems(corpus, oracle, {
      type,
      adapters,
      settings,
      tokens: (item, of) => captureTokens(of, item.source),
    })
  );
  if (dependent.length > 0) {
    process.stderr.write(
      `${type}: ${dependent.length} results change with the time zone; capture them under a ` +
        `\`tz\` setting (D863) or ask the maintainer. Nothing was written for ${type}.\n` +
        dependent
          .slice(0, 20)
          .map((d) => `  ${d}\n`)
          .join('')
    );
    process.exit(1);
  }
  writeFileSync(join(CAPTURED_V12_DIR, `${type}.jsonl`), formatCapture(shareTokens(lines)));
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  process.stdout.write(`${type}: ${lines.length} lines (${seconds} s)\n`);
}
