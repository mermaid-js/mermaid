/**
 * Contract checker for `@mermaid-js/mermaid-max` (D910, mermaid-js/mermaid-v13#1714):
 * every fixture that renders without warnings in `mermaid` must render the exact same SVG string
 * in `@mermaid-js/mermaid-max`.
 */
import type { CorpusItem } from './types.ts';

export interface ContractRenderer {
  render: (
    id: string,
    text: string,
    options?: { now?: number }
  ) => Promise<{ svg: string; warnings: readonly unknown[] }>;
}

export interface ContractOptions {
  id: string;
  now: number;
}

export interface ContractDiff {
  id: string;
  reason: string;
}

export interface ContractReport {
  compared: number;
  skipped: number;
  diffs: ContractDiff[];
}

/** First index where two unequal strings diverge, with short surrounding context. */
function svgDiffSummary(standardSvg: string, maxSvg: string): string {
  const limit = Math.min(standardSvg.length, maxSvg.length);
  let i = 0;
  while (i < limit && standardSvg.charCodeAt(i) === maxSvg.charCodeAt(i)) i++;
  const snippet = (s: string) => JSON.stringify(s.slice(Math.max(0, i - 20), i + 40));
  return `SVG differs at offset ${i} (mermaid ${standardSvg.length} chars vs mermaid-max ${maxSvg.length} chars): ${snippet(standardSvg)} !== ${snippet(maxSvg)}`;
}

/**
 * Render each corpus item with `standard` and, when `standard` succeeds with zero warnings,
 * render the same item with `max` using identical options and compare their SVG strings.
 */
export async function checkMermaidMaxContract(
  items: Iterable<CorpusItem> | AsyncIterable<CorpusItem>,
  standard: ContractRenderer,
  max: ContractRenderer,
  options: ContractOptions
): Promise<ContractReport> {
  const renderOpts = { now: options.now };
  let compared = 0;
  let skipped = 0;
  const diffs: ContractDiff[] = [];

  for await (const { id, source } of items) {
    let stdRes: { svg: string; warnings: readonly unknown[] };
    try {
      stdRes = await standard.render(options.id, source, renderOpts);
    } catch {
      skipped++;
      continue;
    }
    if (stdRes.warnings.length > 0) {
      skipped++;
      continue;
    }

    compared++;
    let maxRes: { svg: string; warnings: readonly unknown[] };
    try {
      maxRes = await max.render(options.id, source, renderOpts);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      diffs.push({ id, reason: `mermaid-max threw: ${message}` });
      continue;
    }

    if (maxRes.svg !== stdRes.svg) {
      diffs.push({ id, reason: svgDiffSummary(stdRes.svg, maxRes.svg) });
    }
  }

  return { compared, skipped, diffs };
}

/** Throw an Error naming every differing fixture when `report.diffs` is non-empty. */
export function assertMermaidMaxContract(report: ContractReport): void {
  if (report.diffs.length === 0) return;
  const lines = report.diffs.map((d) => `  - ${d.id}: ${d.reason}`);
  throw new Error(
    `mermaid-max contract violation (${report.diffs.length} of ${report.compared} fixtures differ; ${report.skipped} skipped):\n${lines.join('\n')}`
  );
}
