import { readFileSync } from 'node:fs';
import { cellWidth } from '@mermaid-js/core/ascii';
import type { BowtieModel } from '@mermaid-js/diagram-bowtie';
import { createMermaid, type Prepared, type TextRenderResult } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { sourceLabel } from '../ascii/chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

const fixture = (name: string): string =>
  readFileSync(new URL(`../../../../e2e/diagrams/bowtie/${name}.mmd`, import.meta.url), 'utf8');

const normalise = (text: string): string => text.replace(/\s+/g, ' ').trim();

function readingTask(
  result: TextRenderResult,
  charset: 'ascii' | 'unicode',
  prepared: Prepared
): void {
  const model = prepared.parse.model as BowtieModel;
  const rows = result.text.split('\n');
  for (const [index, node] of model.nodes.entries()) {
    const heading = `${node.kind} ${node.id}`;
    expect(rows.filter((row) => row === heading)).toHaveLength(1);
    const next = model.nodes[index + 1];
    const end = rows.indexOf(next ? `${next.kind} ${next.id}` : 'Supplied paths');
    const body = rows.slice(rows.indexOf(heading) + 1, end).join(' ');
    expect(normalise(body)).toBe(
      normalise(sourceLabel(node.label, node.markdown, prepared).join(' '))
    );
  }
  let previous = rows.indexOf('Supplied paths');
  const arrow = charset === 'ascii' ? ' -> ' : ' → ';
  for (const path of model.paths) {
    const heading = `${path.kind} [${path.ast}]`;
    expect(rows.filter((row) => row === heading)).toHaveLength(1);
    const index = rows.indexOf(heading);
    expect(index).toBeGreaterThan(previous);
    expect(rows[index + 1]).toBe('  ' + path.nodes.join(arrow));
    previous = index;
  }
}

textFixtureProperties('bowtie', (_source, result, charset, _layout, prepared) =>
  readingTask(result, charset, prepared)
);

describe('Bowtie text output through the public API (D931)', () => {
  it.each(['ascii', 'unicode'] as const)('pins the notification example in %s', async (charset) => {
    const source = fixture('pr-check/notification');
    const options = { format: 'ascii', ascii: { charset } } as const;
    const api = createMermaid();
    expect(api.supportsFormat('bowtie', 'ascii')).toBe(true);
    await api.prepare(source, options);
    const result = api.renderSync(source, options);
    expect(result.text).toBe(
      readFileSync(
        new URL(`./fixtures/notification.${charset}.txt`, import.meta.url),
        'utf8'
      ).trimEnd()
    );
    expect(result.text).toContain('hazard H\n  Time-sensitive notifications');
    expect(result.text).toContain('topEvent TOP\n  Notification unavailable at review');
  });

  it('retains independent path identities, ordered controls and the one top-event identity', async () => {
    const source = fixture('nightly-check/independent-paths');
    const api = createMermaid();
    const options = { format: 'ascii', ascii: { charset: 'ascii' } } as const;
    const result = await api.render('paths', source, options);
    readingTask(result, 'ascii', await api.prepare(source, options));
    expect(result.text).toContain('  ROUTE -> CHECK -> CONFIRM -> TOP');
    expect(result.text).toContain('  OUTAGE -> TOP');
    expect(result.text).toContain('  TOP -> FALLBACK -> DELAY');
    expect(result.text).toContain('  TOP -> REWORK');
    expect(result.text).not.toContain('H -> TOP');
    expect(result.text).not.toContain('OUTAGE -> CHECK');
  });

  it('wraps full labels at a narrow width and returns complete paths with a width warning', async () => {
    const source = fixture('nightly-check/independent-paths');
    const api = createMermaid();
    const options = { format: 'ascii', ascii: { charset: 'ascii', maxWidth: 24 } } as const;
    const result = await api.render('narrow', source, options);
    readingTask(result, 'ascii', await api.prepare(source, options));
    expect(result.warnings.map((warning) => warning.code)).toContain('ASCII_TOO_WIDE');
    expect(result.text).not.toContain('…');
    expect(result.text.split('\n').every((line) => !line.endsWith(' '))).toBe(true);
  });

  it.each(['ascii', 'unicode'] as const)(
    'preserves wide and combined graphemes and reconstructs styled %s rows',
    async (charset) => {
      const label = '東京 e\u0301 👩‍⚕️ routing';
      const source = fixture('pr-check/notification').replace(
        '"Routing mismatch"',
        JSON.stringify(label)
      );
      const result = await createMermaid().render('wide-label', source, {
        format: 'ascii',
        styled: true,
        ascii: { charset },
      });
      expect(result.text).toContain(label);
      expect(result.columns).toBe(Math.max(...result.text.split('\n').map(cellWidth)));
      expect(result.styledRows.map((row) => row.map((run) => run.text).join('')).join('\n')).toBe(
        result.text
      );
      expect(result.styledRows.flat().some((run) => run.role === 'connector')).toBe(true);
    }
  );

  it('preserves markdown label content and reports emphasis only when plain text loses it', async () => {
    const source = fixture('pr-check/notification').replace(
      '"Routing mismatch"',
      '"`**Routing** mismatch`"'
    );
    const api = createMermaid();
    const plain = await api.render('plain', source, { format: 'ascii' });
    const styled = await api.render('styled', source, { format: 'ascii', styled: true });
    expect(styled.text).toBe(plain.text);
    expect(plain.text).toContain('Routing mismatch');
    expect(plain.warnings).toContainEqual(
      expect.objectContaining({ code: 'ASCII_DROPPED', feature: 'emphasis', astIds: ['n:T'] })
    );
    expect(styled.warnings).not.toContainEqual(
      expect.objectContaining({ code: 'ASCII_DROPPED', feature: 'emphasis' })
    );
    expect(
      styled.styledRows.flat().some((run) => run.text === 'Routing' && run.style?.bold === true)
    ).toBe(true);
  });

  it('retains the parser failure for a barrier on the wrong side', async () => {
    const source = fixture('pr-check/notification').replace(
      'threatPath T --> P',
      'threatPath T --> M'
    );
    await expect(
      createMermaid().render('invalid-path', source, { format: 'ascii' })
    ).rejects.toMatchObject({ code: 'SYNTAX' });
  });
});
