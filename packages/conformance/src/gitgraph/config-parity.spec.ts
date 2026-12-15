import { describe, expect, it } from 'vitest';
import { capturedV12, loadCapture } from '../capture/reader.ts';
import { diffPaths } from '../runner.ts';
import type { CorpusItem } from '../types.ts';
import { CONFIG_CASES, configOf, configSetting } from './config-parity.ts';
import { gitGraphCorpus } from './corpus.ts';
import { gitGraphAdapter, gitGraphV13Snapshot, parseGitGraphForParity } from './v13.ts';
import type { GitParityConfig } from './v13.ts';

/**
 * Model parity under the two config keys the model reads, `mainBranchName` and
 * `mainBranchOrder` (#370). The oracle never applies a diagram's own front matter or `init`
 * directive, so the main suite compares both sides with the defaults; here the e2e fixtures and
 * spec strings that set either key, and a few cases (`config-parity.ts`), run with that config
 * as the site config of v12 and the parse options of v13. v12's side is read from the capture,
 * under a setting named after the config (D863).
 */
const capture = loadCapture('gitgraph');

describe('gitGraph oracle parity under mainBranchName and mainBranchOrder', () => {
  it('matches accept/reject and the model with the config each source sets', async () => {
    const items: (readonly [CorpusItem, GitParityConfig])[] = [];
    for (const item of await gitGraphCorpus()) {
      const config = configOf(item.source);
      if (config) items.push([item, config]);
    }
    // The e2e fixtures with `mainBranchName` / `mainBranchOrder` (7 and 7, some both).
    expect(items.length).toBeGreaterThanOrEqual(7);
    items.push(...CONFIG_CASES);
    const diffs: string[] = [];
    let accepted = 0;
    for (const [item, config] of items) {
      const v12 = capturedV12(capture, item, gitGraphAdapter.id, configSetting(config));
      let v13: ReturnType<typeof gitGraphV13Snapshot> | undefined;
      let error = '';
      try {
        v13 = gitGraphV13Snapshot(parseGitGraphForParity(item.source, config));
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
      if (v12.accepted !== (v13 !== undefined)) {
        diffs.push(
          `${item.id}: v12 ${v12.accepted ? 'accepts' : v12.error}, v13 ${v13 ? 'accepts' : error}`
        );
        continue;
      }
      if (!v12.accepted || !v13) continue;
      accepted++;
      const paths = diffPaths(v12.model, v13);
      if (paths.length > 0) diffs.push(`${item.id}: ${paths.join(', ')}`);
    }
    expect(diffs).toEqual([]);
    expect(accepted).toBeGreaterThanOrEqual(10);
  }, 120_000);
});
