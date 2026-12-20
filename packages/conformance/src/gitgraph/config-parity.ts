/**
 * The sources and configs of `config-parity.spec.ts` (#370), and the setting the capture command
 * reads v12 under for each (`model-capture.ts`, #1611): the config as the site config of v12,
 * in the fields `parse@…` and `model@…` named after it.
 */
import { preprocess } from '@mermaid-js/core/preprocess';
import type { Setting } from '../capture/format.ts';
import type { CorpusItem } from '../types.ts';
import type { GitParityConfig } from './v13.ts';

/** The `mainBranchName` and `mainBranchOrder` a source sets in front matter or directives. */
export function configOf(text: string): GitParityConfig | undefined {
  const pre = preprocess(text);
  const sections = [
    pre.frontMatter?.config?.gitGraph,
    ...pre.directives.map((d) => (d.args as { gitGraph?: unknown } | undefined)?.gitGraph),
  ];
  const out: GitParityConfig = {};
  for (const s of sections) {
    if (typeof s !== 'object' || s === null) continue;
    const { mainBranchName, mainBranchOrder } = s as Record<string, unknown>;
    if (typeof mainBranchName === 'string') out.mainBranchName = mainBranchName;
    if (typeof mainBranchOrder === 'number') out.mainBranchOrder = mainBranchOrder;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Hand-written sources, each with the config it runs under (which its text does not set). */
export const CONFIG_CASES: readonly (readonly [CorpusItem, GitParityConfig])[] = (
  [
    ['gitGraph\ncommit\nbranch a\ncommit\ncheckout trunk\nmerge a', { mainBranchName: 'trunk' }],
    ['gitGraph\ncommit\ncheckout main', { mainBranchName: 'trunk' }],
    ['gitGraph\ncommit\nbranch a\nbranch b order:1\nbranch c', { mainBranchOrder: 2 }],
    ['gitGraph\ncommit\nbranch x order:3\nbranch y order:1', { mainBranchOrder: 0 }],
    ['gitGraph\ncommit\nbranch trunk', { mainBranchName: 'trunk', mainBranchOrder: 5 }],
  ] as const
).map(([source, config], k) => [{ id: `gitGraph-config-cases/${k}`, source }, config]);

/** The config `item` runs under: a case's own, else the one its text sets. */
export function itemConfig(item: CorpusItem): GitParityConfig | undefined {
  const known = CONFIG_CASES.find(([c]) => c.id === item.id);
  return known ? known[1] : configOf(item.source);
}

/** A config as a capture setting (`format.ts`), and back. */
export function configSetting(config: GitParityConfig): Setting {
  const setting: Record<string, string> = {};
  if (config.mainBranchName !== undefined) setting.mainBranchName = config.mainBranchName;
  if (config.mainBranchOrder !== undefined)
    setting.mainBranchOrder = String(config.mainBranchOrder);
  return setting;
}

export function settingConfig(setting: Setting): GitParityConfig {
  const config: GitParityConfig = {};
  if (setting.mainBranchName !== undefined) config.mainBranchName = setting.mainBranchName;
  if (setting.mainBranchOrder !== undefined)
    config.mainBranchOrder = Number(setting.mainBranchOrder);
  return config;
}
