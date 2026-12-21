import { describe, expect, it } from 'vitest';
import { cook, DROP, firstHole, localOffset, QUOTE, SourceOffsets, sourceView } from './index.ts';
import type { SourceView } from './index.ts';
import { isPlainRange } from './source-view.ts';

describe('sourceView', () => {
  it('cuts line comments out of the text and records them as holes', () => {
    const src = 'a\n  %% note\nb\n';
    const view = sourceView(src, 0, []);
    expect(view.text).toBe('a\nb\n');
    expect(view.holes).toEqual([{ start: 2, end: 12, kind: 'comment' }]);
  });
});

describe('sourceView: removed spans and offsets', () => {
  it('cuts directives and maps text offsets back to the source', () => {
    //           0123456789012345678
    const src = 'a %%{init: {}}%% b';
    const view = sourceView(src, 0, [{ start: 2, end: 16 }]);
    expect(view.text).toBe('a  b');
    expect(view.holes).toEqual([{ start: 2, end: 16, kind: 'directive' }]);
    const at = new SourceOffsets(view.runs ?? new Uint32Array());
    expect([0, 1, 2, 3].map((i) => at.source(i))).toEqual([0, 1, 16, 17]);
    // Backwards too, and a source offset inside the hole maps to the text after it.
    expect(at.source(0)).toBe(0);
    expect(localOffset(view, 17)).toBe(3);
    expect(localOffset(view, 5)).toBe(2);
    expect(firstHole(view, 0)).toBe(0);
    expect(firstHole(view, 16)).toBe(1);
  });

  it('starts at `from`: a comment before it is not removed', () => {
    const src = '%% x\nflowchart\n%% y\nA';
    const view = sourceView(src, 5, []);
    expect(view.holes).toEqual([{ start: 15, end: 20, kind: 'comment' }]);
  });

  it('keeps `%%{` lines and a bare `%%` line, as v12 did', () => {
    const src = '%%{x\n%%\nA';
    expect(sourceView(src, 0, []).holes).toEqual([]);
  });

  it.each(['%%\n', '  %%\r\n', '%% note\n%%\n', '%%\n\n%%\n'])(
    'cuts an empty comment before the diagram: %j (#8946)',
    (prefix) => {
      const view = sourceView(prefix + 'timeline', 0, []);
      expect(view.text).toBe('timeline');
      expect(new SourceOffsets(view.runs ?? new Uint32Array()).source(0)).toBe(prefix.length);
      expect(view.holes.every((hole) => hole.kind === 'comment')).toBe(true);
    }
  );

  it('cuts a leading empty comment after a directive like a nonempty comment', () => {
    const directive = '%%{init: {}}%%';
    const prefix = directive + '\n%%\n';
    const view = sourceView(prefix + 'timeline', 0, [{ start: 0, end: directive.length }]);
    expect(view.text).toBe('timeline');
    expect(view.holes).toEqual([{ start: 0, end: prefix.length, kind: 'comment' }]);
    expect(new SourceOffsets(view.runs ?? new Uint32Array()).source(0)).toBe(prefix.length);
  });

  it('cuts a leading empty comment at a nonzero body offset', () => {
    const front = '---\ntitle: T\n---\n';
    const prefix = front + '%%\n';
    const view = sourceView(prefix + 'timeline', front.length, []);
    expect(view.text).toBe(front + 'timeline');
    expect(view.holes).toEqual([{ start: front.length, end: prefix.length, kind: 'comment' }]);
  });

  it('preserves empty leading comments for lexers that handle them', () => {
    const src = '%% note\n%%\nC4Context';
    const view = sourceView(src, 0, [], { stripLeadingEmptyComments: false });
    expect(view.text).toBe('%%\nC4Context');
    expect(view.holes).toEqual([{ start: 0, end: 8, kind: 'comment' }]);
  });

  it('keeps bare comment lines inside the diagram, as v12 did', () => {
    const src = 'timeline\n%%\n2002 : a';
    expect(sourceView(src, 0, []).text).toBe(src);
  });

  it('leaves text with nothing to remove uncopied', () => {
    const view = sourceView('A --> B', 0, []);
    expect(view).toMatchObject({ text: 'A --> B', runs: undefined, mask: undefined, holes: [] });
  });
});

describe('sourceView: tag quotes and dropped semicolons', () => {
  it('marks the quotes of `="x"` inside a tag, which cook reads as apostrophes', () => {
    //           0123456789012
    const src = 'A<b c="d">e</b>';
    const view = sourceView(src, 0, []);
    expect(view.mask?.[6]).toBe(QUOTE);
    expect(view.mask?.[8]).toBe(QUOTE);
    expect(cook(src, 0, src.length, view)).toBe("A<b c='d'>e</b>");
  });

  it('drops the last `;` of a style line with a colour, as encodeEntities did', () => {
    //           0123456789012345678901
    const src = 'style A fill:#f00;x;\nB;';
    const view = sourceView(src, 0, []);
    expect(view.mask?.[19]).toBe(DROP);
    expect(view.mask?.[17]).toBe(0);
    expect(view.holes).toEqual([{ start: 19, end: 20, kind: 'drop' }]);
    expect(view.text).toBe('style A fill:#f00;x\nB;');
  });

  it('drops nothing on a style line without `:…#`', () => {
    expect(sourceView('style A fill:red;', 0, []).holes).toEqual([]);
  });
});

/** The `%%{…}%%` ranges of `src`, as core's preprocess reports them. */
const directivesOf = (src: string) =>
  [...src.matchAll(/%%\{[\s\S]*?\}%%/g)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
  }));

// v12 removed directives, then line comments from what was left, then dropped the semicolons
// from that (#185): a directive that starts partway through a line takes its lines with it.
describe('sourceView: directives that start mid-line', () => {
  it.each([
    ['classDiagram\nA %%{init: {\n  %%x "a": 1}}%%\nB', 'classDiagram\nA \nB', {}],
    [
      'flowchart LR\nA %%{init: {\n  %%x "a": 1}}%%\nB',
      'flowchart LR\nA \nB',
      { braceNewline: true },
    ],
  ])('a `%%` line inside one is not a comment: %j', (src, text, options) => {
    const directives = directivesOf(src);
    const view = sourceView(src, 0, directives, options);
    expect(view.text).toBe(text);
    expect(view.holes).toEqual(directives.map((d) => ({ ...d, kind: 'directive' })));
  });

  it.each([
    ['classDiagram\nA : x %%{init: {"a":"style"}}%% :#y;\nB', 'classDiagram\nA : x  :#y;\nB', {}],
    [
      'flowchart LR\nA["x %%{init: {"a":"style"}}%% :#y; z"]\nB',
      'flowchart LR\nA["x  :#y; z"]\nB',
      { braceNewline: true },
    ],
  ])('text inside one does not drop a `;`: %j', (src, cooked, options) => {
    const view = sourceView(src, 0, directivesOf(src), options);
    expect(view.mask?.includes(DROP) ?? false).toBe(false);
    expect(view.holes.map((h) => h.kind)).toEqual(['directive']);
    expect(cook(src, 0, src.length, view)).toBe(cooked);
  });

  it("a `style` that the cut directive completes drops the line's last `;`", () => {
    const src = 'sty%%{init: {}}%%le A fill:#f00;';
    const view = sourceView(src, 0, directivesOf(src));
    expect(view.holes.map((h) => h.kind)).toEqual(['directive', 'drop']);
    expect(view.text).toBe('style A fill:#f00');
  });
});

describe('cook', () => {
  it('decodes entity placeholders and turns CRLF into LF', () => {
    const src = 'x #amp; #35; #a\r\ny';
    expect(cook(src, 0, src.length, sourceView(src, 0, []))).toBe('x &amp; &#35; #a\ny');
  });

  it('keeps a `#name;` core cannot decode as written, and a typed `&name;` too (#777)', () => {
    const src = 'a #colon; #bogus; #fff; &bogus; #1a; #999;';
    expect(cook(src, 0, src.length, sourceView(src, 0, []))).toBe(
      'a &colon; #bogus; #fff; &bogus; #1a; &#999;'
    );
  });

  it('skips a removed span inside the range', () => {
    const src = 'a\n%% c\nb';
    expect(cook(src, 0, src.length, sourceView(src, 0, []))).toBe('a\nb');
  });

  it('keeps a CR and an LF that a removed span left side by side as two line ends', () => {
    // v12 turned the CR into an LF before it removed the comment line.
    const src = 'a\r%% c\n\nb\r\nc';
    expect(cook(src, 0, src.length, sourceView(src, 0, []))).toBe('a\n\nb\nc');
  });
});

/** `isPlainRange` as it was, with a slice and a regex: the reference for the character loop. */
function isPlainRangeByRegex(src: string, start: number, end: number, view: SourceView): boolean {
  const { mask, braceNewline, holes } = view;
  const k = firstHole(view, start);
  const split = (holes[k]?.start ?? end) < end || (k > 0 && holes[k - 1]?.end === start);
  return (
    !split &&
    !(braceNewline ? /[\r#}]/ : /[\r#]/).test(src.slice(start, end)) &&
    (!braceNewline || src.charCodeAt(start - 1) !== 0x7d) &&
    !(mask?.subarray(start, end).some((b) => b !== 0) ?? false)
  );
}

describe('isPlainRange', () => {
  // Pieces that touch every condition: removed spans, CR, `#` and entities, `}` before line
  // breaks, tag quotes and dropped semicolons (the mask), and Unicode blanks.
  const pieces = [
    'a',
    'B c',
    ' ',
    '\t',
    '\n',
    '\r',
    '\r\n',
    '#',
    '#amp;',
    '#35;',
    '}',
    '} \n',
    '{',
    '%%',
    '%% c\n',
    '%%{init: {}}%%',
    '<b c="d">',
    '"',
    ';',
    'style A fill:#f00;',
    'classDef x f:#0f0;',
    '\u00a0',
    '\ufeff',
    '\u2028',
    '\u3000',
    'é',
  ];
  let seed = 7;
  const next = (n: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return (seed >>> 8) % n;
  };

  it('agrees with the regex check on every range of generated sources', () => {
    let ranges = 0;
    for (let t = 0; t < 400; t++) {
      let src = '';
      for (let j = next(9); j >= 0; j--) src += pieces[next(pieces.length)];
      for (const braceNewline of [false, true]) {
        const from = next(Math.min(src.length, 4) + 1);
        const view = sourceView(src, from, directivesOf(src), { braceNewline });
        for (let start = from; start <= src.length; start++) {
          for (let end = start; end <= src.length; end++) {
            ranges++;
            if (isPlainRange(src, start, end, view) !== isPlainRangeByRegex(src, start, end, view))
              expect.fail(`${JSON.stringify(src)} [${start}, ${end}) braceNewline ${braceNewline}`);
          }
        }
      }
    }
    expect(ranges).toBeGreaterThan(50_000);
  });
});

describe('SourceOffsets', () => {
  it('starts at the run holding `near`, and still walks both ways', () => {
    const src = 'a\n%% c\nb\n%% d\nc\n%% e\nd';
    const runs = sourceView(src, 0, []).runs ?? new Uint32Array();
    const at = new SourceOffsets(runs, 4);
    expect([4, 5, 0, 2, 6].map((i) => at.source(i))).toEqual([14, 15, 0, 7, 21]);
  });
});

describe('per-diagram options', () => {
  it('marks no tag quotes and drops no `;` when the type did not', () => {
    const src = 'A<b c="d"> style A fill:#f00 x;';
    const view = sourceView(src, 0, [], { tagQuotes: false, styleSemicolons: false });
    expect(view.mask).toBeUndefined();
    expect(view.holes).toEqual([]);
    expect(cook(src, 0, src.length, view)).toBe(src);
  });

  it('collapses `}` then blanks then a line break only when braceNewline is set', () => {
    const src = 'a}  \nb';
    expect(cook(src, 0, src.length, sourceView(src, 0, []))).toBe('a}  \nb');
    expect(cook(src, 0, src.length, sourceView(src, 0, [], { braceNewline: true }))).toBe('a}\nb');
  });
});

/** Fastest of five timings of `reps` runs, in ms (Date.now: core has no Node types). */
const fastest = (run: () => unknown, reps: number): number => {
  let best = Infinity;
  for (let t = 0; t < 5; t++) {
    const t0 = Date.now();
    for (let r = 0; r < reps; r++) run();
    best = Math.min(best, Date.now() - t0);
  }
  return best;
};

/** Enough repetitions for the small input to take about 8 ms, so the clock's 1 ms step is noise. */
const repsFor = (run: () => unknown): number => {
  let reps = 1;
  for (;;) {
    const t0 = Date.now();
    for (let r = 0; r < reps; r++) run();
    if (Date.now() - t0 >= 8 || reps >= 1024) return reps;
    reps *= 2;
  }
};

// R-PARSE-7: each shape is timed at n and 4n; linear predicts ~4x, quadratic ~16x, the bar is 8x.
describe('source view runs in linear time', () => {
  const run = (src: string) => () =>
    cook(src, 0, src.length, sourceView(src, 0, [], { braceNewline: true }));

  it.each([
    ['style lines', 'style A fill:#f00;;;;\n'],
    ['one style line', 'style A fill:#f00 ;'],
    ['comment lines', '  %% c\n'],
    ['open tags', '<a b="c" d="e"'],
    ['braces and blanks', '}   \n #x; '],
  ])('%s', (_name, unit) => {
    const small = run(unit.repeat(5_000));
    const large = run(unit.repeat(20_000));
    const reps = repsFor(small);
    let ratio = Infinity;
    for (let attempt = 0; attempt < 3 && ratio >= 8; attempt++)
      ratio = Math.min(ratio, fastest(large, reps) / Math.max(fastest(small, reps), 1));
    expect(ratio).toBeLessThan(8);
  });
});
