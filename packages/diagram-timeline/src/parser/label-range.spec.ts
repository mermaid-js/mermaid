import { describe, expect, it } from 'vitest';
import { parseTimeline } from '../testing.ts';

/** Each AST node's id and the text its `labelRange` spans (D944), `null` without one. */
const labels = (src: string) =>
  parseTimeline(src).ast.children.map((n) => [
    n.id,
    n.labelRange ? src.slice(n.labelRange.start, n.labelRange.end) : null,
  ]);

describe('timeline label ranges (D944)', () => {
  it('spans the title, sections, periods and events without keywords or `:`', () => {
    const src = [
      'timeline',
      '  title History of  media ',
      '  accTitle: Media',
      '  section 2002 - 2006',
      '    2002 : LinkedIn',
      '    2004 : Facebook : Google',
      '         : "`**md** event`"',
      '  section',
      '  Bare name',
    ].join('\n');
    expect(labels(src)).toEqual([
      ['st:1', null],
      ['st:2', 'History of  media'],
      ['st:3', null],
      ['sec:1', '2002 - 2006'],
      ['per:1', '2002'],
      ['ev:1.1', 'LinkedIn'],
      ['per:2', '2004'],
      ['ev:2.1', 'Facebook'],
      ['ev:2.2', 'Google'],
      ['ev:2.3', '**md** event'],
      ['sec:2', 'Bare name'],
    ]);
  });
});
