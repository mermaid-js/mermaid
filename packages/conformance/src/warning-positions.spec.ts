import { beforeAll, describe, expect, it } from 'vitest';
import { createLanguageService } from '@mermaid-js/language-service';
import { createMermaid, type Warning } from 'mermaid';

/** Warning code, range and related projected for parity comparison against language-service. */
function shapeOf(items: readonly Pick<Warning, 'code' | 'range' | 'related'>[]) {
  return items.map(({ code, range, related }) => ({
    code,
    range,
    ...(related ? { related } : {}),
  }));
}

describe('Warning positions match @mermaid-js/language-service (#9345)', () => {
  const ls = createLanguageService();

  beforeAll(async () => {
    await ls.preload({ types: ['flowchart', 'gitGraph'] });
  });

  it.each([
    [
      'gitGraph duplicate commit id (range + related)',
      ['gitGraph', '  commit id: "A"', '  commit id: "A"', ''].join('\n'),
    ],
    [
      'flowchart STYLE_UNKNOWN_NODE (range)',
      ['flowchart LR', '  A --> B', '  style Ghost fill:#f9f', ''].join('\n'),
    ],
    [
      'preprocess invalid directive JSON (range)',
      ['%%{init: {bad}}%%', 'flowchart LR', '  A --> B', ''].join('\n'),
    ],
    [
      'preprocess unsafe YAML key in front matter (range)',
      [
        '---',
        'config:',
        '  __proto__:',
        '    polluted: true',
        '---',
        'flowchart LR',
        '  A --> B',
        '',
      ].join('\n'),
    ],
  ])('%s matches across parse(), render(), renderSync(), and language-service', async (_, text) => {
    const lsWarnings = ls
      .update('file:///test.mmd', text)
      .diagnostics()
      .filter((d) => d.severity === 'warning');
    expect(lsWarnings.length).toBeGreaterThan(0);

    const expected = shapeOf(lsWarnings);
    const m = createMermaid();
    const parsed = await m.parse(text);
    const rendered = await m.render('parity', text);
    const sync = m.renderSync(text);

    expect(shapeOf(parsed.warnings)).toEqual(expected);
    expect(shapeOf(rendered.warnings)).toEqual(expected);
    expect(shapeOf(sync.warnings)).toEqual(expected);
  });

  it('embedded and nested mermaid block warnings match language-service outer UTF-16 ranges', async () => {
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

    const lsWarnings = ls
      .update('file:///embed.mmd', text)
      .diagnostics()
      .filter((d) => d.severity === 'warning');
    expect(lsWarnings.map((d) => d.code)).toEqual(['STYLE_UNKNOWN_NODE', 'GIT_DUPLICATE_ID']);

    const byCode = (items: readonly Pick<Warning, 'code' | 'range' | 'related'>[]) =>
      new Map(shapeOf(items).map((w) => [w.code, w]));

    const expected = byCode(lsWarnings);
    const m = createMermaid();
    const rendered = await m.render('embed-parity', text);
    const sync = m.renderSync(text);

    for (const warnings of [rendered.warnings, sync.warnings]) {
      const got = byCode(warnings.filter((w) => w.range !== undefined));
      expect(got).toEqual(expected);
    }
  });
});
