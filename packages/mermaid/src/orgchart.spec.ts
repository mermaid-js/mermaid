import { describe, expect, it } from 'vitest';
import { assertInert } from '@mermaid-js/core/svg';
import { cellWidth } from '@mermaid-js/core/ascii';
import { orgchart } from '@mermaid-js/diagram-orgchart';
import { ascii } from '@mermaid-js/diagram-orgchart/ascii';
import { createMermaid } from './index.ts';
import { createMermaid as createSlim } from './slim.ts';

describe('orgchart diagrams', () => {
  it.each(['orgchart', 'orgchart-beta'])('detects and renders the %s keyword', async (header) => {
    const mermaid = createMermaid();
    const source = `${header}%% chart\n  CEO\n    Engineer`;
    expect(mermaid.detectType(source)).toBe('orgchart');
    const result = await mermaid.render('org-keyword', source);
    expect(result.svg).toContain('>Engineer</text>');
    const slim = createSlim();
    await slim.registerPlugins([orgchart]);
    expect((await slim.render('slim-keyword', source)).svg).toContain('>Engineer</text>');
  });

  it.each(['orgcharts', 'orgchart-betax', 'orgchart-alpha'])(
    'does not detect %s as an org chart',
    (header) => {
      expect(() => createMermaid().detectType(`${header}\n  CEO`)).toThrow();
    }
  );

  it('renders a hierarchy with staff, labels, a title and accessible text', async () => {
    const mermaid = createMermaid();
    const result = await mermaid.render(
      'org',
      `orgchart-beta
title Company
accTitle: Organization
accDescr: Reporting lines
  ceo[CEO] "Anna"
    staff Finance "Bob"
    Engineering
    Sales`
    );
    expect(result.diagramType).toBe('orgchart');
    expect(result.svg).toContain('class="orgchart-node orgchart-node-staff"');
    expect(result.svg).toContain('class="orgchart-connector orgchart-connector-staff"');
    expect(result.svg).toContain('data-id="ceo"');
    expect(result.svg).toContain('>Anna</text>');
    expect(result.svg).toContain('>Company</text>');
    expect(result.svg).toContain('<title id="org-title">Organization</title>');
    expect(result.svg).toContain('<desc id="org-desc">Reporting lines</desc>');
    expect(result.svg.match(/<title\b/g)).toHaveLength(1);
    expect(result.svg.match(/<desc\b/g)).toHaveLength(1);
    expect(result.svg).toContain('aria-labelledby="org-title"');
    expect(result.svg).toContain('aria-describedby="org-desc"');
    assertInert(result.svg);
  });

  it('renders a single node without connectors', async () => {
    const result = await createMermaid().render('single', 'orgchart-beta\n  CEO "Anna Andersson"');
    expect(result.svg.match(/class="orgchart-node orgchart-node-regular"/g)).toHaveLength(1);
    expect(result.svg).toContain('>Anna Andersson</text>');
    expect(result.svg).not.toContain('class="orgchart-connector');
    expect(result.warnings).toEqual([]);
  });

  it('keeps node identifiers separate from accessibility element IDs', async () => {
    const { svg } = await createMermaid().render(
      'org',
      'orgchart\naccTitle: Team\naccDescr: Members\n  title[CEO]\n    desc[Engineer]'
    );
    const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(svg).toContain('<title id="org-title">Team</title>');
    expect(svg).toContain('<desc id="org-desc">Members</desc>');
    expect(svg).toContain('data-id="title"');
    expect(svg).toContain('data-id="desc"');
  });

  it('passes cell geometry to postLayout and draws the returned layout', async () => {
    const mermaid = createMermaid();
    const input = 'orgchart\n  CEO';
    const baseline = await mermaid.render('plain', input, { format: 'ascii' });
    const geometries: { units: string; width: number; height: number }[] = [];
    await mermaid.registerPlugins([
      {
        id: 'shift-orgchart',
        postLayout(laid) {
          if (laid.kind !== 'custom' || laid.diagram !== 'orgchart') return laid;
          const layout = laid.layout;
          if (
            typeof layout !== 'object' ||
            layout === null ||
            !('width' in layout) ||
            !('height' in layout) ||
            !('chartX' in layout) ||
            typeof layout.width !== 'number' ||
            typeof layout.height !== 'number' ||
            typeof layout.chartX !== 'number'
          )
            throw new Error('Unexpected orgchart layout');
          geometries.push({ units: laid.units, width: layout.width, height: layout.height });
          return {
            ...laid,
            layout: { ...layout, width: layout.width + 2, chartX: layout.chartX + 2 },
          };
        },
      },
    ]);
    const shifted = await mermaid.render('shifted', input, { format: 'ascii' });
    expect(geometries).toEqual([{ units: 'cell', width: 7, height: 3 }]);
    expect(shifted.text).toBe(
      baseline.text
        .split('\n')
        .map((row) => `  ${row}`)
        .join('\n')
    );
  });

  it.each([
    ['Research &amp; Development', 'Anna'],
    ['CEO', 'Planning &amp; Legal Operations'],
  ])('decodes entities before measuring and drawing %s / %s', async (primary, secondary) => {
    const mermaid = createMermaid();
    mermaid.initialize({ deterministic: true });
    const source = `orgchart-beta
title Research &amp; Development
  root[${primary}] "${secondary}"`;
    const encoded = await mermaid.render('entities', source);
    const literal = await mermaid.render('entities', source.replaceAll('&amp;', '&'));
    expect(encoded.svg).toBe(literal.svg);
    expect(encoded.svg).toContain('>Research &amp; Development</text>');
    expect(encoded.svg).not.toContain('&amp;amp;');
    assertInert(encoded.svg);
  });

  it.each(['Company', 'A very long company title that is wider than its only node'])(
    'centers the visible title above the chart: %s',
    async (title) => {
      const { svg } = await createMermaid().render(
        'title-position',
        `orgchart-beta
title ${title}
  CEO`
      );
      const viewBox = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg)!;
      const titleTag = /<text class="orgchart-title"([^>]*)>/.exec(svg)![1]!;
      const titleX = Number(/\bx="([^"]+)"/.exec(titleTag)![1]);
      const titleY = Number(/\by="([^"]+)"/.exec(titleTag)![1]);
      const chartY = Number(
        /class="orgchart" transform="translate\([^, ]+[, ]+([^)]+)\)"/.exec(svg)![1]
      );
      expect(titleX).toBeCloseTo(Number(viewBox[1]) / 2, 0);
      expect(titleY).toBeGreaterThan(0);
      expect(titleY).toBeLessThan(chartY);
      expect(chartY).toBeLessThan(Number(viewBox[2]));
      expect(titleTag).toContain('text-anchor="middle"');
      expect(titleTag).toContain('fill=');
    }
  );

  it('rejects invalid charts and escapes labels', async () => {
    const mermaid = createMermaid();
    await expect(mermaid.render('bad', 'orgchart-beta\n A\n B')).rejects.toMatchObject({
      code: 'SYNTAX',
    });

    const result = await mermaid.render('safe', 'orgchart-beta\n  "<script>alert(1)</script>"');
    expect(result.svg).not.toContain('<script>');
    assertInert(result.svg);
  });

  it('renders text output and honors the natural-size setting', async () => {
    const mermaid = createMermaid();
    const input = 'orgchart-beta\n  CEO\n    staff Finance\n    Engineering';
    const text = await mermaid.render('tree', input, { format: 'ascii' });
    expect(text.text).toContain('Finance');
    expect(text.text).toContain('┌');
    expect(text.text).not.toContain('[staff]');
    expect(text.text).toContain('Engineering');
    const roomy = await mermaid.render('roomy', input, {
      format: 'ascii',
      config: { ascii: { charset: 'ascii', padding: 'roomy' } },
    });
    expect(roomy.text).toContain('Finance');
    expect(roomy.text).toMatch(/^\+[-]+\+/m);
    expect(roomy.text.split('\n').length).toBeGreaterThan(text.text.split('\n').length);
    const result = await mermaid.render('natural', input, {
      config: { orgchart: { useMaxWidth: false } },
    });
    expect(result.svg).not.toContain('width="100%"');
    const fitted = await mermaid.render('fitted', input);
    expect(fitted.svg).toContain('width="100%"');
  });

  it('can be registered explicitly with mermaid/slim', async () => {
    const mermaid = createSlim();
    const input = 'orgchart-beta\n  CEO\n    Engineer';
    await expect(mermaid.render('missing', input)).rejects.toMatchObject({
      code: 'UNSUPPORTED_DIAGRAM',
    });
    await mermaid.registerPlugins([{ ...orgchart, ascii }]);
    expect((await mermaid.render('slim', input)).svg).toContain('>Engineer</text>');
    expect((await mermaid.render('slim-text', input, { format: 'ascii' })).text).toContain(
      'Engineer'
    );
  });

  it.each(['unicode', 'ascii'] as const)(
    'draws boxed orgcharts using %s glyphs',
    async (charset) => {
      const mermaid = createMermaid();
      const result = await mermaid.render(
        'boxes',
        'orgchart-beta\n  CEO\n    staff HR\n    staff Legal\n    A\n      A1\n    B',
        { format: 'ascii', config: { ascii: { charset } } }
      );
      expect(result.text).toMatchSnapshot();
      const rows = result.text.split('\n');
      expect(rows.findIndex((row) => row.includes('HR'))).toBe(
        rows.findIndex((row) => row.includes('Legal'))
      );
      expect(rows.find((row) => row.includes('A') && !row.includes('A1'))).toContain('B');
      if (charset === 'ascii') expect(result.text).toMatch(/^[\x20-\x7e\n]*$/);
      for (const row of rows) expect(row).toBe(row.trimEnd());
    }
  );

  it('centers wide labels and secondary labels without breaking box borders', async () => {
    const mermaid = createMermaid();
    const result = await mermaid.render(
      'wide',
      'orgchart-beta\ntitle Team\n  CEO "Anna"\n    staff "漢字" "e\u0301"\n    R&D',
      { format: 'ascii', styled: true }
    );
    expect(result.text).toMatchSnapshot();
    expect(result.styledRows.map((row) => row.map((run) => run.text).join('')).join('\n')).toBe(
      result.text
    );
    const roles = result.styledRows
      .flat()
      .map((run) => run.role)
      .filter((role) => role !== undefined);
    expect(new Set(roles)).toEqual(new Set(['border', 'label', 'connector']));
    expect(result.text).not.toContain('(Anna)');
    const boxRows = result.text.split('\n').filter((row) => row.startsWith('│'));
    expect(boxRows.length).toBeGreaterThan(0);
    expect(new Set(boxRows.map((row) => cellWidth(row.split(/[│├┤]/)[1]!))).size).toBe(1);
    const single = await mermaid.render('only', 'orgchart-beta\n  CEO', {
      format: 'ascii',
    });
    expect(single.text).toBe('┌─────┐\n│ CEO │\n└─────┘');
    const staffOnly = await mermaid.render('staff-only', 'orgchart-beta\n  CEO\n    staff HR', {
      format: 'ascii',
    });
    expect(staffOnly.text).toContain('│ HR  ├───┘');
    await expect(
      mermaid.render('limited', 'orgchart-beta\n  CEO\n    Engineer', {
        format: 'ascii',
        config: { limits: { maxLayoutWork: 10 } },
      })
    ).rejects.toMatchObject({ code: 'LIMIT' });
  });
});
