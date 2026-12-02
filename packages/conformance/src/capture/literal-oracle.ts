/**
 * An oracle that answers from v12's results written as literals (D863: bounded values are
 * literals), for the specs that test the harness itself (`runner.spec.ts`, `corpus.spec.ts`)
 * with a handful of sources. It answers only the sources it was given: any other source throws,
 * so a spec cannot compare with an answer nobody wrote down.
 */
import type { Oracle, OracleResult } from '../oracle.ts';

/** What v12 answered for one source: the diagram type and a DB the adapter reads, or the error. */
export type LiteralAnswer = { diagramType: string; db: unknown } | { error: string };

export function literalOracle(answers: Readonly<Record<string, LiteralAnswer>>): Oracle {
  const answer = (text: string): LiteralAnswer => {
    const found = Object.hasOwn(answers, text) ? answers[text] : undefined;
    if (!found) throw new Error(`no literal v12 answer for ${JSON.stringify(text)}`);
    return found;
  };
  return {
    version: '12.2.0',
    detect: (text) => {
      const found = answer(text);
      return 'diagramType' in found ? found.diagramType : undefined;
    },
    parse: (text) => {
      const found = answer(text);
      const result: OracleResult =
        'diagramType' in found
          ? { accepted: true, diagramType: found.diagramType, db: found.db }
          : { accepted: false, error: found.error };
      return Promise.resolve(result);
    },
  };
}

/** A v12 pie DB as the pie fixture adapter (`fixtures/pie-plugin.ts`) reads it. */
export const pieV12Db = (
  title: string,
  showData: boolean,
  sections: [string, number][]
): { getDiagramTitle(): string; getShowData(): boolean; getSections(): Map<string, number> } => ({
  getDiagramTitle: () => title,
  getShowData: () => showData,
  getSections: () => new Map(sections),
});

/** v12 12.2.0's message for a negative pie value `value` of slice `label`. */
export const negativePieError = (label: string, value: number): string =>
  `"${label}" has invalid value: ${value}. Negative values are not allowed in pie charts. ` +
  'All slice values must be >= 0.';
