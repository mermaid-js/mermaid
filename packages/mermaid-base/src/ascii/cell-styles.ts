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
  const { foreground, background, bold, italic } = owner.style;
  return {
    ...owner,
    style: {
      ...(foreground && parseColor(foreground) && { foreground }),
      ...(background && parseColor(background) && { background }),
      ...(bold !== undefined && { bold }),
      ...(italic !== undefined && { italic }),
    },
  };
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
    return lines.map((line, y) => this.row(line, this.spans.get(y)));
  }

  private row(line: string, spans?: Span[]): StyledTextRun[] {
    if (!line) return [];
    if (!spans?.length) return [{ text: line }];
    const clusters = graphemes(line);
    const width = clusters.reduce((cells, cluster) => cells + cluster.width, 0);
    const owners = new Array<Owner | undefined>(width);
    for (const { start, end, owner } of spans)
      owners.fill(owner, Math.max(0, start), Math.max(0, end));
    const runs: StyledTextRun[] = [];
    let x = 0;
    let last: Owner | undefined;
    let text = '';
    for (const cluster of clusters) {
      const owner = owners[x];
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
}
