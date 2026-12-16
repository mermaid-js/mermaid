import { describe, expect, it } from 'vitest';
import { anchorId, buildSnippet, hashView, initialView } from './configReferenceView.js';
import { loadConfigReferenceData } from './configSchemaLoader.js';

const data = loadConfigReferenceData();
const item = (path: string) => data.items.find((i) => i.path === path)!;

describe('the view a configuration reference URL opens', () => {
  it('searches every scope for a query', () => {
    expect(initialView({ q: 'curve' }, '', data)).toEqual({
      query: 'curve',
      scope: 'all',
      showDeprecated: false,
    });
  });

  it('opens the scope of the card a hash names, whatever is showing', () => {
    expect(hashView('#sequence-actormargin', data)).toEqual({
      query: '',
      scope: 'sequence',
      showDeprecated: false,
      targetId: 'sequence-actormargin',
    });
    expect(hashView('#no-such-key', data)).toBeUndefined();
    expect(hashView('', data)).toBeUndefined();
  });

  it('takes the first of repeated query parameters', () => {
    expect(initialView({ q: ['theme', 'curve'] }, '', data).query).toBe('theme');
    expect(initialView({ scope: ['sequence', 'gantt'] }, '', data).scope).toBe('sequence');
  });

  it('ignores a scope the reference does not have', () => {
    expect(initialView({ scope: 'nope' }, '', data).scope).toBe('global');
    expect(initialView({ scope: 'all' }, '', data).scope).toBe('all');
    expect(initialView({ q: '   ' }, '', data)).toEqual({
      query: '',
      scope: 'global',
      showDeprecated: false,
    });
  });

  it('opens the scope of a deep-linked key and names the card to scroll to', () => {
    const target = anchorId('sequence.actorMargin');
    expect(initialView({}, `#${target}`, data)).toEqual({
      query: '',
      scope: 'sequence',
      showDeprecated: false,
      targetId: target,
    });
  });

  it('shows deprecated keys for a deep link to one', () => {
    const view = initialView({}, `#${anchorId('flowchart.htmlLabels')}`, data);
    expect(view).toMatchObject({ scope: 'flowchart', showDeprecated: true });
  });

  it('keeps the default view for a hash that is no key', () => {
    expect(initialView({}, '#scope-global', data)).toEqual({
      query: '',
      scope: 'global',
      showDeprecated: false,
    });
  });
});

describe('the snippet a card copies', () => {
  it('writes front matter for a key diagram text may set', () => {
    expect(buildSnippet(item('sequence.actorMargin'), 'yaml')).toBe(
      ['---', 'config:', '  sequence:', '    actorMargin: 50', '---'].join('\n')
    );
  });

  it('writes JS for an integrator-only key, whatever the format', () => {
    expect(buildSnippet(item('imageLabels'), 'yaml')).toBe(
      ['mermaid.initialize({', '  imageLabels: false,', '});'].join('\n')
    );
  });

  it('imports what the sample names', () => {
    expect(buildSnippet(item('fontTables'), 'js')).toBe(
      [
        "import recursive from 'mermaid/fonts/recursive.json' with { type: 'json' };",
        '',
        'mermaid.initialize({',
        '  fontTables: [recursive],',
        '});',
      ].join('\n')
    );
  });
});
