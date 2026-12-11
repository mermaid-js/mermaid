import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_FONT_FAMILY,
  Style,
  labelSource,
  layoutLabel,
  tableMeasurer,
  type FontKey,
  type MeasuredLabel,
} from '@mermaid-js/core/text';
import { loadCapture } from './capture/reader.ts';
import type { CapturedWord } from './capture/format.ts';
import { REPO_ROOT, corpusFromDir, v12DecodeEntities } from './index.ts';
import { LABELS_DIR } from './labels-capture.ts';

/**
 * Label layout (#10) over the real labels of the e2e flowchart fixtures, as mermaid@12 parses
 * them: no label overflows its box at the default font, and labels without markdown bullets
 * keep v12's lines, words and emphasis. v12's labels and its `markdownToLines` of each come from
 * the checked-in capture (D863, #1618, `labels-capture.ts`).
 */

interface CorpusLabel {
  id: string;
  text: string;
  markdown: boolean;
  /** v12's `markdownToLines` of a markdown label. */
  v12Lines?: CapturedWord[][];
}

const FONT: FontKey = { family: DEFAULT_FONT_FAMILY, size: 16, weight: 400 };
// v12's flowchart `wrappingWidth` default.
const WRAPPING_WIDTH = 200;
const RE_BULLET_LINE = /^[ \t]*[-*] +\S/m;
// An HTML tag other than `<br>`: v12's markdownToLines keeps it as words, and its HTML label
// then draws it. What v13 does with it (R-TEXT-3, D566) is in core's label.spec.ts.
const RE_HTML = /<\/?(?!br\b)[a-zA-Z][^<>]*>/i;
// A tag v13 does not draw: v12's HTML label rendered or sanitised it, v13 shows it as written
// (#1440, MIGRATION "Labels and text"), so such a label is not compared.
const RE_UNDRAWN = /<\/?(?!(?:br|b|strong|i|em|u|ins|s|strike|del|sub|sup)[\s/>])[a-zA-Z][^<>]*>/i;
// A backtick in a label v12 read as markdown: only a shape-data label keeps one (v12 took the
// backticks off a markdown string). v12's markdownToLines dropped a code span and its text; v13
// draws it as inline code, and reads a shape-data value in backticks as a markdown string
// without them (#1368, #1432), so such a label is not compared.
const BACKTICK = '`';
// v12's markdownToLines dropped markdown links and their text; v13 draws them as inline links
// (D907), so such a label is not compared with v12.
const MD_LINK = '](';

const labels: CorpusLabel[] = [];

beforeAll(async () => {
  const capture = loadCapture('flowchart');
  for await (const item of corpusFromDir(join(REPO_ROOT, LABELS_DIR), LABELS_DIR)) {
    for (const label of capture.get(item, 'labels'))
      labels.push({
        id: `${item.id} ${label.where}`,
        text: v12DecodeEntities(label.text),
        markdown: label.markdown,
        v12Lines: label.lines,
      });
  }
}, 120_000);

// A plain label is read by the label handler, as every diagram type reads one (D797): it breaks
// at a written `\n`, as v12 did. A markdown label is laid out as v12 gave it, so that the specs
// below compare the layout's markdown with v12's (the handler also breaks a markdown string at a
// written `\n`, where v12 did not: a divergence of its own).
const layout = (label: CorpusLabel, maxWidth: number): MeasuredLabel => {
  const source = label.markdown
    ? { text: label.text, markup: 'markdown' as const }
    : labelSource(label.text);
  return layoutLabel(source.text, FONT, maxWidth, tableMeasurer, source);
};

describe('label layout over the e2e flowchart labels', () => {
  it('finds plain and markdown labels', () => {
    expect(labels.length).toBeGreaterThan(1000);
    expect(labels.filter((l) => l.markdown).length).toBeGreaterThan(20);
  });

  it('never lets a line overflow its box at the default font and wrapping width', () => {
    const overflows: string[] = [];
    for (const label of labels) {
      const box = layout(label, WRAPPING_WIDTH);
      if (box.width > WRAPPING_WIDTH) overflows.push(`${label.id}: box ${box.width}`);
      box.lines.forEach((line, i) => {
        // Re-measure every run, so a stale width cannot hide an overflow.
        let w = box.indents[i] ?? 0;
        for (const run of line) w += tableMeasurer.width(run.text, FONT, run.style);
        if (w > box.width + 1e-9) overflows.push(`${label.id}: line ${i} ${w} > ${box.width}`);
      });
      if (box.height !== box.lines.length * box.lineHeight) overflows.push(`${label.id}: height`);
    }
    expect(overflows).toEqual([]);
  });

  it('keeps v12 lines, words and emphasis for markdown labels without bullets', () => {
    const STYLE = { normal: 0, strong: Style.Bold, em: Style.Italic };
    const changed: string[] = [];
    for (const label of labels) {
      if (!label.markdown || RE_BULLET_LINE.test(label.text) || RE_HTML.test(label.text)) continue;
      if (label.text.includes(BACKTICK) || label.text.includes(MD_LINK)) continue;
      // v12's createText turned the first <br> into <br/> before splitting markdown (captured).
      if (!label.v12Lines) throw new Error(`${label.id}: captured without v12's lines`);
      const expected = label.v12Lines
        .map((line) => line.map(([content, type]) => `${content}:${STYLE[type]}`).join(' '))
        .filter((line) => line !== '');
      const actual = layout(label, Infinity).lines.map((line) =>
        line
          .flatMap((run) =>
            run.text
              .split(' ')
              .filter((w) => w !== '')
              .map((w) => `${w}:${run.style}`)
          )
          .join(' ')
      );
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        changed.push(
          `${label.id}\n  v12: ${JSON.stringify(expected)}\n  v13: ${JSON.stringify(actual)}`
        );
      }
    }
    expect(changed).toEqual([]);
  });

  it('keeps the text v12 shows for plain labels', () => {
    // v12 draws plain labels as HTML: lines break at \n, the two characters \n and <br>, tags
    // are elements and character references are decoded. v13 keeps that text where it draws
    // the tags.
    const ENTITIES: Record<string, string> = {
      quot: '"',
      amp: '&',
      lt: '<',
      gt: '>',
      nbsp: '\u00a0',
      colon: ':',
      semi: ';',
      dollar: '$',
      vert: '|',
      lpar: '(',
      rpar: ')',
      lsqb: '[',
      rsqb: ']',
      lcub: '{',
      rcub: '}',
      percnt: '%',
      plus: '+',
    };
    const changed: string[] = [];
    for (const label of labels) {
      if (label.markdown || RE_UNDRAWN.test(label.text)) continue;
      const expected = label.text.split(/\\n|\n|<br\s*\/?>/gi).map((line) =>
        line
          .replaceAll(/<\/?[a-zA-Z][^<>]*>/g, '')
          .replaceAll(/&(\w+);/g, (all, name: string) => ENTITIES[name] ?? all)
          .replaceAll(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .join(' ')
      );
      const actual = layout(label, Infinity).lines.map((line) => line.map((r) => r.text).join(''));
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        changed.push(
          `${label.id}\n  v12: ${JSON.stringify(expected)}\n  v13: ${JSON.stringify(actual)}`
        );
      }
    }
    expect(changed).toEqual([]);
  });
});
