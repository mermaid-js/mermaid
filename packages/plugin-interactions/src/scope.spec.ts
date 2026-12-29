import { describe, expect, it } from 'vitest';
import { rootsFor } from './scope.ts';
import { mounted } from './testing/fake-dom.ts';

describe('rootsFor', () => {
  it('matches a data-id holding a character the writer writes as a numeric reference', () => {
    // escAttr writes tab, LF and CR as `&#9;`, `&#10;` and `&#13;`; the DOM reads them back.
    const own = '<svg><g data-id="a&#9;b&#10;c&amp;d"></g></svg>';
    const other = '<svg><g data-id="x"></g></svg>';
    const { el, root } = mounted(own + other);
    const [first] = root.children;
    expect(rootsFor(el, own)).toEqual([first]);
  });
});

it('selects the render root by id, not identical contents or an embedded root', () => {
  const own = '<svg id="ours"><g data-id="A"></g></svg>';
  const other = '<svg id="other"><g data-id="A"></g></svg>';
  const { el, root } = mounted(other + own);
  const [, second] = root.children;
  expect(rootsFor(el, own)).toEqual([second]);
  expect(rootsFor(el, '<svg id="missing"><g data-id="A"></g></svg>')).toEqual([]);
  const ambiguous = mounted(own + own);
  expect(rootsFor(ambiguous.el, own)).toEqual([]);
  const embedded = mounted('<svg id="outer"><g>' + own + '</g></svg>');
  expect(rootsFor(embedded.el, own)).toEqual([]);
});

it('binds a lone root whose id was changed by the host, but not a different diagram', () => {
  const own = '<svg id="ours"><g data-id="A"></g></svg>';
  const { el, root } = mounted(own.replace('id="ours"', 'id="host"'));
  expect(rootsFor(el, own)).toEqual([root.children[0]]);
  expect(rootsFor(el, own.replace('data-id="A"', 'data-id="B"'))).toEqual([]);
});
