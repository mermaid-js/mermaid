/**
 * The numbers of the `layout-tala` package (#1466): size, speed against `layered` on the bench
 * corpus, and the adapter's share of a layout. Reported only; #1480 sets the gates.
 *
 *   pnpm --filter bench tala [--runs 20]
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  measureAdapterShare,
  measureTalaSize,
  measureTalaSpeed,
  talaCorpus,
} from '../layout-tala.ts';
import { round } from '../stats.ts';
import { parseArgs } from './args.ts';

const args = parseArgs(process.argv.slice(2));
const runs = args.num('runs', 20);
const log = (line: string) => process.stdout.write(line + '\n');

const outdir = mkdtempSync(join(tmpdir(), 'bench-tala-'));
const size = await measureTalaSize(outdir);
rmSync(outdir, { recursive: true, force: true });
const corpus = await talaCorpus();
const speed = measureTalaSpeed(corpus, runs);
const share = measureAdapterShare(corpus, runs);

log('@mermaid-js/layout-tala');
log(`  size, entry (loads with the plugin)   ${size.entry.raw} B raw, ${size.entry.gzip} B gzip`);
log(`  size, engine (loads on layout: tala)  ${size.engine.raw} B raw, ${size.engine.gzip} B gzip`);
log(`  speed, ${speed.graphs} corpus graphs, ${runs} runs`);
log(`    layered   ${round(speed.layeredMs, 2)} ms`);
log(`    tala      ${round(speed.talaMs, 2)} ms (seeds 1, 2, 3)`);
log(`    ratio     ${round(speed.ratio, 3)}`);
log(`  adapter share on ${share.id} (${share.size} nodes, groups and edges)`);
log(`    in + out  ${round(share.adapterMs, 3)} ms`);
log(`    layout    ${round(share.totalMs, 3)} ms`);
log(`    share     ${round(share.share * 100, 1)} %`);
