import type { StyledTextRun } from '@mermaid-js/core';
import { parseColor } from '@mermaid-js/core/theme';
import { graphemes } from '@mermaid-js/core/ascii';

type Owner = Omit<StyledTextRun, 'text'>;

interface Span {
  start: number;
  end: number;
  owner: Owner;
}

function validated(owner: Owner): Owner {
  if (!owner.style) return owner;
  const { style, ...semantics } = owner;
  const foreground = style.foreground?.trim();
  const background = style.background?.trim();
  const { bold, italic } = style;
  const checked = {
    ...(foreground && parseColor(foreground) && { foreground }),
    ...(background && parseColor(background) && { background }),
    ...(bold !== undefined && { bold }),
    ...(italic !== undefined && { italic }),
  };
  return Object.keys(checked).length ? { ...semantics, style: checked } : semantics;
}

function rowOwners(width: number, spans: readonly Span[]) {
  const cells = new Array<Owner | undefined>(width);
  const breaks = new Map<number, Owner[]>();
  for (const { start, end, owner } of spans) {
    if (start === end) {
      const owners = breaks.get(start);
      if (owners) owners.push(owner);
      else breaks.set(start, [owner]);
    } else cells.fill(owner, Math.max(0, start), Math.max(0, end));
  }
  return { cells, breaks };
}

/** Draw-order spans keep ownership independent of the glyph, including spaces and repeated labels. */
export class CellStyles {
  private readonly spans = new Map<number, Span[]>();

  private readonly checked = new WeakMap<Owner, Owner>();

  private validate(owner: Owner): Owner {
    if (!owner.style) return owner;
    let result = this.checked.get(owner);
    if (!result) {
      result = validated(owner);
      this.checked.set(owner, result);
    }
    return result;
  }

  readonly mark = (x: number, y: number, width: number, owner: Owner): void => {
    const row = this.spans.get(y) ?? [];
    row.push({ start: x, end: x + width, owner: this.validate(owner) });
    this.spans.set(y, row);
  };

  rows(lines: readonly string[]): StyledTextRun[][] {
    return lines.map((line, y) => {
      if (!line) return [];
      const spans = this.spans.get(y);
      return spans?.length ? styledLine(line, spans) : [{ text: line }];
    });
  }
}

function styledLine(line: string, spans: Span[]): StyledTextRun[] {
  const clusters = graphemes(line);
  const width = clusters.reduce((cells, cluster) => cells + cluster.width, 0);
  const { cells, breaks } = rowOwners(width, spans);
  const runs: StyledTextRun[] = [];
  let x = 0;
  let last: Owner | undefined;
  let nextBreak = 0;
  let text = '';
  for (const cluster of clusters) {
    let owner = cells[x];
    if (cluster.width) nextBreak = 0;
    else {
      const authored = cluster.text === '\u200b' ? breaks.get(x)?.[nextBreak++] : undefined;
      owner = authored ?? (x > 0 ? last : owner);
    }
    if (text && owner !== last) {
      runs.push({ ...last, text });
      text = '';
    }
    last = owner;
    text += cluster.text;
    x += cluster.width;
  }
  runs.push({ ...last, text });
  return runs;
}
