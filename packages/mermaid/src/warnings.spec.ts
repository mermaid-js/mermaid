import { describe, expect, it } from 'vitest';
import { createMermaid, type Warning } from './index.ts';

const DUPLICATE_GIT = ['gitGraph', '  commit id: "A"', '  commit id: "A"', ''].join('\n');

const UNKNOWN_STYLE = ['flowchart LR', '  A --> B', '  style Ghost fill:#f9f', ''].join('\n');

const UNSAFE_YAML = [
  '---',
  'config:',
  '  __proto__:',
  '    polluted: true',
  '---',
  'flowchart LR',
  '  A --> B',
  '',
].join('\n');

const slice = (text: string, w: Warning): string | undefined =>
  w.range ? text.slice(w.range.start, w.range.end) : undefined;

describe('Warning.range and Warning.related (#9345)', () => {
  it('preserves UTF-16 range and related on parse(), render(), and renderSync()', async () => {
    const m = createMermaid();
    const parsed = await m.parse(DUPLICATE_GIT);
    const rendered = await m.render('git-dup', DUPLICATE_GIT);
    const sync = m.renderSync(DUPLICATE_GIT);

    const firstA = DUPLICATE_GIT.indexOf('"A"');
    const secondA = DUPLICATE_GIT.indexOf('"A"', firstA + 1);

    for (const warnings of [parsed.warnings, rendered.warnings, sync.warnings]) {
      const w = warnings.find((item) => item.code === 'GIT_DUPLICATE_ID');
      expect(w).toBeDefined();
      expect(w?.range).toEqual({ start: secondA, end: secondA + 3 });
      expect(slice(DUPLICATE_GIT, w!)).toBe('"A"');
      expect(w?.related).toHaveLength(1);
      expect(w?.related?.[0]?.range).toEqual({ start: firstA, end: firstA + 3 });
      expect(DUPLICATE_GIT.slice(w!.related![0]!.range.start, w!.related![0]!.range.end)).toBe(
        '"A"'
      );
    }
  });

  it('preserves range on parser warnings without related and on preprocess warnings', async () => {
    const m = createMermaid();
    const flowParsed = await m.parse(UNKNOWN_STYLE);
    const flowRendered = await m.render('flow-style', UNKNOWN_STYLE);
    const flowSync = m.renderSync(UNKNOWN_STYLE);

    const ghostAt = UNKNOWN_STYLE.indexOf('Ghost');
    for (const warnings of [flowParsed.warnings, flowRendered.warnings, flowSync.warnings]) {
      const w = warnings.find((item) => item.code === 'STYLE_UNKNOWN_NODE');
      expect(w).toBeDefined();
      expect(w?.range).toEqual({ start: ghostAt, end: ghostAt + 'Ghost'.length });
      expect(slice(UNKNOWN_STYLE, w!)).toBe('Ghost');
      expect(w?.related).toBeUndefined();
      expect('related' in w!).toBe(false);
    }

    const preParsed = await m.parse(UNSAFE_YAML);
    const preRendered = await m.render('pre-warn', UNSAFE_YAML);
    const preSync = m.renderSync(UNSAFE_YAML);

    const protoAt = UNSAFE_YAML.indexOf('__proto__');
    for (const warnings of [preParsed.warnings, preRendered.warnings, preSync.warnings]) {
      const w = warnings.find((item) => item.code === 'YAML_UNSAFE_KEY');
      expect(w).toBeDefined();
      expect(w?.range).toEqual({ start: protoAt, end: protoAt + '__proto__'.length });
      expect(slice(UNSAFE_YAML, w!)).toBe('__proto__');
    }
  });

  it('defensively copies range and related so mutating returned warnings cannot corrupt cached results', async () => {
    const m = createMermaid();
    const firstA = DUPLICATE_GIT.indexOf('"A"');
    const secondA = DUPLICATE_GIT.indexOf('"A"', firstA + 1);
    const expectedRange = { start: secondA, end: secondA + 3 };
    const expectedRelatedRange = { start: firstA, end: firstA + 3 };

    const mutate = (w: Warning) => {
      const mutable = w as unknown as {
        range: { start: number; end: number };
        related: { message: string; range: { start: number; end: number } }[];
      };
      mutable.range.start = 999;
      mutable.range.end = 1000;
      mutable.related[0]!.message = 'mutated';
      mutable.related[0]!.range.start = 888;
      mutable.related[0]!.range.end = 889;
      mutable.related.push({ message: 'extra', range: { start: 0, end: 1 } });
    };

    const p1 = await m.parse(DUPLICATE_GIT);
    const originalMessage = p1.warnings[0]!.related![0]!.message;
    mutate(p1.warnings[0]!);

    const p2 = await m.parse(DUPLICATE_GIT);
    expect(p2.warnings[0]!.range).toEqual(expectedRange);
    expect(p2.warnings[0]!.related).toEqual([
      { message: originalMessage, range: expectedRelatedRange },
    ]);

    const r1 = await m.render('cache-1', DUPLICATE_GIT);
    mutate(r1.warnings[0]!);

    const r2 = await m.render('cache-2', DUPLICATE_GIT);
    expect(r2.warnings[0]!.range).toEqual(expectedRange);
    expect(r2.warnings[0]!.related).toEqual([
      { message: originalMessage, range: expectedRelatedRange },
    ]);

    const s1 = m.renderSync(DUPLICATE_GIT);
    mutate(s1.warnings[0]!);

    const s2 = m.renderSync(DUPLICATE_GIT);
    expect(s2.warnings[0]!.range).toEqual(expectedRange);
    expect(s2.warnings[0]!.related).toEqual([
      { message: originalMessage, range: expectedRelatedRange },
    ]);
  });

  it('shifts range and related on warnings from embedded mermaid blocks into outer coordinates', async () => {
    const text = [
      'flowchart LR',
      '  A --> blk',
      '  mermaid blk["History"] {',
      '    gitGraph',
      '      commit id: "A"',
      '      commit id: "A"',
      '  }',
      '',
    ].join('\n');

    const firstA = text.indexOf('"A"');
    const secondA = text.indexOf('"A"', firstA + 1);
    const expectedRange = { start: secondA, end: secondA + 3 };
    const expectedRelatedRange = { start: firstA, end: firstA + 3 };

    const m = createMermaid();
    const svgRes = await m.render('embed-svg', text);
    const syncRes = m.renderSync(text);
    const asciiRes = await m.render('embed-ascii', text, { format: 'ascii' });

    for (const warnings of [svgRes.warnings, syncRes.warnings, asciiRes.warnings]) {
      const w = warnings.find((item) => item.code === 'GIT_DUPLICATE_ID');
      expect(w).toBeDefined();
      expect(w?.range).toEqual(expectedRange);
      expect(slice(text, w!)).toBe('"A"');
      expect(w?.related).toHaveLength(1);
      expect(w?.related?.[0]?.range).toEqual(expectedRelatedRange);
      expect(text.slice(w!.related![0]!.range.start, w!.related![0]!.range.end)).toBe('"A"');
    }

    // Mutating the returned embedded warning must not corrupt subsequent cached draws.
    const dup = svgRes.warnings.find((item) => item.code === 'GIT_DUPLICATE_ID')! as unknown as {
      range: { start: number; end: number };
      related: { range: { start: number; end: number } }[];
    };
    dup.range.start = 0;
    dup.related[0]!.range.start = 0;

    const again = m.renderSync(text);
    const wAgain = again.warnings.find((item) => item.code === 'GIT_DUPLICATE_ID');
    expect(wAgain?.range).toEqual(expectedRange);
    expect(wAgain?.related?.[0]?.range).toEqual(expectedRelatedRange);
  });

  it('shifts warnings from nested embedded blocks once without double-shifting', async () => {
    const text = [
      'flowchart LR',
      '  A --> outer',
      '  mermaid outer["Outer"] {',
      '    flowchart LR',
      '      X --> inner',
      '      style Ghost fill:#f9f',
      '      mermaid inner["Inner"] {',
      '        gitGraph',
      '          commit id: "Dup"',
      '          commit id: "Dup"',
      '      }',
      '  }',
      '',
    ].join('\n');

    const ghostAt = text.indexOf('Ghost');
    const firstDup = text.indexOf('"Dup"');
    const secondDup = text.indexOf('"Dup"', firstDup + 1);

    const m = createMermaid();
    const res = await m.render('nested-embed', text);
    const sync = m.renderSync(text);

    for (const warnings of [res.warnings, sync.warnings]) {
      const styleW = warnings.find((w) => w.code === 'STYLE_UNKNOWN_NODE');
      expect(styleW?.range).toEqual({ start: ghostAt, end: ghostAt + 'Ghost'.length });
      expect(slice(text, styleW!)).toBe('Ghost');

      const gitW = warnings.find((w) => w.code === 'GIT_DUPLICATE_ID');
      expect(gitW?.range).toEqual({ start: secondDup, end: secondDup + '"Dup"'.length });
      expect(slice(text, gitW!)).toBe('"Dup"');
      expect(gitW?.related).toHaveLength(1);
      expect(gitW?.related?.[0]?.range).toEqual({
        start: firstDup,
        end: firstDup + '"Dup"'.length,
      });
      expect(text.slice(gitW!.related![0]!.range.start, gitW!.related![0]!.range.end)).toBe(
        '"Dup"'
      );
    }
  });

  it('omits range and related cleanly on config, layout, render, ASCII, and embedded-config warnings', async () => {
    const m = createMermaid();

    const assertPositionless = (w: Warning | undefined, label: string) => {
      expect(w, label).toBeDefined();
      expect(w!.range, `${label} range`).toBeUndefined();
      expect(w!.related, `${label} related`).toBeUndefined();
      expect('range' in w!, `${label} has range key`).toBe(false);
      expect('related' in w!, `${label} has related key`).toBe(false);
      expect('line' in w!, `${label} has line key`).toBe(false);
      expect('column' in w!, `${label} has column key`).toBe(false);
    };

    // ConfigWarning (CONFIG_SECURE_KEY)
    const configRes = await m.render(
      'pos-cfg',
      '---\nconfig:\n  securityLevel: loose\n---\nflowchart LR\n  A --> B\n'
    );
    assertPositionless(
      configRes.warnings.find((w) => w.code === 'CONFIG_SECURE_KEY'),
      'CONFIG_SECURE_KEY'
    );

    // Layout warning (LAYOUT_UNKNOWN)
    const layoutRes = await m.render(
      'pos-layout',
      '---\nconfig:\n  layout: nonexistent-layout\n---\nflowchart LR\n  A --> B\n'
    );
    assertPositionless(
      layoutRes.warnings.find((w) => w.code === 'LAYOUT_UNKNOWN'),
      'LAYOUT_UNKNOWN'
    );

    // Render warning (URL_REFUSED)
    const renderRes = await m.render(
      'pos-render',
      'flowchart LR\n  A --> B\n  click A "javascript:alert(1)"\n'
    );
    assertPositionless(
      renderRes.warnings.find((w) => w.code === 'URL_REFUSED'),
      'URL_REFUSED'
    );

    // ASCII warning (ASCII_TOO_WIDE)
    const asciiRes = await m.render('pos-ascii', 'flowchart LR\n  Alpha --> Beta\n', {
      format: 'ascii',
      ascii: { maxWidth: 4 },
    });
    assertPositionless(
      asciiRes.warnings.find((w) => w.code === 'ASCII_TOO_WIDE'),
      'ASCII_TOO_WIDE'
    );

    // Embedded block config warning (EMBED_CONFIG_IGNORED)
    const embedCfgRes = await m.render(
      'pos-embed-cfg',
      [
        'flowchart LR',
        '  mermaid blk {',
        '    ---',
        '    config:',
        '      securityLevel: loose',
        '    ---',
        '    flowchart LR',
        '      X --> Y',
        '  }',
        '',
      ].join('\n')
    );
    assertPositionless(
      embedCfgRes.warnings.find((w) => w.code === 'EMBED_CONFIG_IGNORED'),
      'EMBED_CONFIG_IGNORED'
    );
  });
});
