// cspell:words titlex
import { describe, expect, it } from 'vitest';
import { language } from '@mermaid-js/diagram-railroad/language';
import { loadCapture } from '../capture/reader.ts';
import type { CorpusItem } from '../types.ts';
import { railroadGateCorpus } from './corpus.ts';
import { HINT_CASES, hintItem } from './language-hints.ts';
import type { RailroadSnapshot } from './v12.ts';

/**
 * D513's hints (#616) say what mermaid\@12 does, so the oracle checks them:
 * - `RAILROAD_TITLE_PREFIX` at `titleW`: v12 has no rule `titleW`, and reads `W` as a rule's
 *   name where the rest is a rule; where no hint is given for a name glued to `title`, v12
 *   rejects the text (its lexer has no name starting there);
 * - `RAILROAD_TITLE_RULE`: v12 has no rule named `title`;
 * - `RAILROAD_SEMI_COMMENT`: v12 rejects the text (the `;` it swallowed ended no rule), and a
 *   deliberate end-of-line comment inside a rule, with no hint, is accepted.
 * Over hand-written cases per notation (`language-hints.ts`) and over the railroad gate corpus,
 * with v12's verdicts and models as captured (D863).
 */
const capture = loadCapture('railroad');
const hintsOf = (source: string) =>
  language
    .parse(source, { keepTokens: true })
    .diagnostics.filter((d) => d.code.startsWith('RAILROAD_') && d.severity === 'info');

/** Every disagreement between `source`'s hints and what v12 does with it. */
function problems(id: string, item: CorpusItem): string[] {
  const { source } = item;
  const v12 = capture.get(item, 'parse');
  const rules =
    v12.accepted && v12.diagramType.startsWith('railroad')
      ? (
          Object.values(capture.get(item, 'model'))[0] as { model: RailroadSnapshot }
        ).model.rules.map((r) => r.name)
      : [];
  const out: string[] = [];
  for (const h of hintsOf(source)) {
    const word = source.slice(h.range.start, h.range.end);
    if (h.code === 'RAILROAD_TITLE_PREFIX' && rules.includes(word))
      out.push(`${id}: v12 has a rule ${word}`);
    if (h.code === 'RAILROAD_TITLE_RULE' && rules.includes('title'))
      out.push(`${id}: v12 has a rule title`);
    if (h.code === 'RAILROAD_SEMI_COMMENT' && v12.accepted)
      out.push(`${id}: v12 accepts the text the \`;\` hint says fails`);
  }
  return out;
}

describe('railroad D513 hints say what mermaid@12 does', () => {
  it.each(HINT_CASES)('%s %j', (header, body, hints, accepted) => {
    const item = hintItem(header, body);
    expect(hintsOf(item.source).map((h) => h.code)).toEqual(hints);
    expect(capture.get(item, 'parse').accepted).toBe(accepted);
    expect(problems(body, item)).toEqual([]);
  });

  it('over the gate corpus', async () => {
    const found: string[] = [];
    let hinted = 0;
    for (const item of await railroadGateCorpus()) {
      if (hintsOf(item.source).length === 0) continue;
      hinted++;
      found.push(...problems(item.id, item));
    }
    expect(hinted).toBeGreaterThan(10);
    expect(found).toEqual([]);
  }, 300_000);
});
