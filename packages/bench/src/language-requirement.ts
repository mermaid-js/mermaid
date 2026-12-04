/**
 * The language-service bench (R-LANG-4, D90) for requirement, as `language-venn.ts` does for
 * venn: one editing cycle on the committed 50k-character requirement diagram,
 * `fixtures/language/requirement-50k.mmd`, and `requirement-quoted-50k.mmd` with the same shape and every
 * name quoted with `#`, `&` and `%` in it (264 and 216 requirements of the six kinds with all four
 * fields, an element and a relation to it for every third, a relation between each two in a
 * row, and `style`, `:::` and `class` lines). A cycle is `update` (a full re-parse) and then
 * every query: diagnostics, folding ranges, semantic tokens, and definition, references,
 * prepareRename, rename (it goes through, so the service parses the renamed text to check it,
 * D92), astAt and hover at a cursor on the requirement `r3` where it is defined, and completions
 * after the first ` -> ` (a re-parse with a probe). Budget: ≤ 15 ms per cycle (D156) on the
 * reference runner. The CLI is `src/cli/language-requirement.ts`.
 */
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import type { DocumentSnapshot, LanguageService } from '@mermaid-js/language-service';
import { FIXTURES_DIR } from './fixtures.ts';
import { runLanguageCycle, type CycleAnswers } from './language.ts';
import { median } from './stats.ts';

export const REQUIREMENT_FIXTURE = readFileSync(
  `${FIXTURES_DIR}language/requirement-50k.mmd`,
  'utf8'
);
/**
 * The same shape with every name in quotes and holding `#`, `&` and `%` (`"r#3 & 3%"`): names
 * that are not bare, which completion and rename must write quoted.
 */
export const REQUIREMENT_QUOTED_FIXTURE = readFileSync(
  `${FIXTURES_DIR}language/requirement-quoted-50k.mmd`,
  'utf8'
);

const STAGES = [
  'update',
  'diagnostics',
  'foldingRanges',
  'semanticTokens',
  'definition',
  'references',
  'prepareRename',
  'rename',
  'astAt',
  'completions',
  'hover',
] as const;
type Stage = (typeof STAGES)[number];

/** The cursor: on the requirement `r3` (or `"r#3 & 3%"`) where it is defined. */
const cursorOf = (text: string) => {
  const m = / ("?)r#?3\b/.exec(text);
  return m ? m.index + 1 + (m[1]?.length ?? 0) : 0;
};
/** Completions: right after the first ` -> `, where a box name goes. */
const completionAt = (text: string) => text.indexOf(' -> ') + 4;

/** One requirement cycle on `text`; `time` is called after each stage. */
export function requirementCycle(
  service: LanguageService,
  text: string,
  time?: (stage: Stage) => void
): { doc: DocumentSnapshot; answers: CycleAnswers } {
  return runLanguageCycle(
    service,
    text,
    {
      uri: 'bench:///requirement-50k.mmd',
      at: cursorOf(text),
      completionAt: completionAt(text),
      renameTo: 'renamedReq',
    },
    time
  );
}

export interface RequirementMeasurement {
  chars: number;
  runs: number;
  /** Median ms of the whole cycle. */
  total: number;
  /** Best ms of the whole cycle. */
  best: number;
  /** Median ms per stage. */
  stages: Record<Stage, number>;
}

/** Medians over `runs` cycles, after `warmup` unmeasured ones; `texts(i)` is run i's text. */
export function measureRequirement(
  service: LanguageService,
  texts: (run: number) => string,
  { runs = 50, warmup = 10 } = {}
): RequirementMeasurement {
  for (let i = 0; i < warmup; i++) requirementCycle(service, texts(i));
  const totals: number[] = [];
  const perStage = new Map<Stage, number[]>(STAGES.map((s) => [s, []]));
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    let last = start;
    requirementCycle(service, texts(warmup + i), (stage) => {
      const now = performance.now();
      perStage.get(stage)!.push(now - last);
      last = now;
    });
    totals.push(last - start);
  }
  const stages = Object.fromEntries(
    STAGES.map((s) => [s, median(perStage.get(s)!) ?? 0])
  ) as Record<Stage, number>;
  return {
    chars: texts(0).length,
    runs,
    total: median(totals) ?? 0,
    best: Math.min(...totals),
    stages,
  };
}
