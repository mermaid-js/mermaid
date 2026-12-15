import { describe, expect, it } from 'vitest';
import { Canvas, drawText } from '@mermaid-js/core/ascii';
import type { Warning } from '@mermaid-js/core';
import {
  asciiDropped,
  asciiRoute,
  centredTitleLines,
  droppedFeatures,
  trimmed,
} from './diagram.ts';
import type { AsciiDroppedWarning, AsciiRouteWarning } from './diagram.ts';

const WHAT = { style: 'colours and styles', curve: 'edge curves', accessibility: 'accTitle' };
const STATEMENTS = { style: ['Style', 'ClassDef'], accessibility: ['AccTitle'] };

const ast = {
  type: 'Document',
  id: 'doc',
  children: [
    { type: 'Style', id: 'style:1' },
    { type: 'AccTitle', id: 'accTitle:1' },
    { type: 'ClassDef', id: 'classDef:1' },
  ],
};

describe('droppedFeatures', () => {
  it('reports nothing when nothing is found and there is no AST', () => {
    expect(droppedFeatures(WHAT, STATEMENTS).warnings(undefined)).toEqual([]);
  });

  it('reports one warning per kind, in the order of `what`, element ids before statement ids', () => {
    const dropped = droppedFeatures(WHAT, STATEMENTS);
    dropped.add('curve');
    dropped.add('style', 'A');
    dropped.add('style', 'A');
    expect(dropped.warnings(ast)).toEqual([
      {
        code: 'ASCII_DROPPED',
        feature: 'style',
        astIds: ['A', 'style:1', 'classDef:1'],
        message: 'Text output has no colours and styles; dropped.',
      },
      {
        code: 'ASCII_DROPPED',
        feature: 'curve',
        astIds: [],
        message: 'Text output has no edge curves; dropped.',
      },
      {
        code: 'ASCII_DROPPED',
        feature: 'accessibility',
        astIds: ['accTitle:1'],
        message: 'Text output has no accTitle; dropped.',
      },
    ]);
  });

  it("names a kind's keys in its message", () => {
    const dropped = droppedFeatures(WHAT, STATEMENTS);
    dropped.add('curve');
    expect(dropped.warnings(undefined, { curve: ' (curve)' })[0]?.message).toBe(
      'Text output has no edge curves (curve); dropped.'
    );
  });
});

describe('the ASCII warning types', () => {
  it('asciiDropped gives an AsciiDroppedWarning of its feature kinds, which is a Warning', () => {
    const dropped: AsciiDroppedWarning<'style' | 'curve'> = asciiDropped<'style' | 'curve'>(
      'style',
      ['A'],
      'colours',
      ' (fill)'
    );
    const warning: Warning = dropped;
    expect(warning).toEqual({
      code: 'ASCII_DROPPED',
      feature: 'style',
      astIds: ['A'],
      message: 'Text output has no colours (fill); dropped.',
    });
  });

  it('asciiRoute gives an AsciiRouteWarning naming each edge once, or nothing', () => {
    const route: AsciiRouteWarning | undefined = asciiRoute(
      [{ edge: 'e1' }, { edge: 'e2' }, { edge: 'e1' }],
      'edges',
      (edge) => [edge, `${edge}:label`]
    );
    const warning: Warning | undefined = route;
    expect(warning).toEqual({
      code: 'ASCII_ROUTE',
      astIds: ['e1', 'e1:label', 'e2', 'e2:label'],
      message: 'No free lane for edges e1, e2; their lines touch other lines or text.',
    });
    expect(asciiRoute([], 'edges')).toBeUndefined();
  });
});

describe('trimmed', () => {
  it('trims ASCII margins while preserving full-width spaces and their cell positions', () => {
    const canvas = new Canvas(5, 1);
    drawText(canvas, 1, 0, '\u3000X');
    expect(trimmed(canvas)).toEqual({ text: '\u3000X', left: 1, top: 0 });
  });

  it('drops the blank rows at the ends and the common left margin, and says how many', () => {
    const canvas = new Canvas();
    drawText(canvas, 4, 2, 'ab');
    drawText(canvas, 3, 4, 'c');
    expect(trimmed(canvas)).toEqual({ text: ' ab\n\nc', top: 2, left: 3 });
  });

  it('reads drawn text as a canvas', () => {
    expect(trimmed('\n\n  x\n   y\n\n')).toEqual({ text: 'x\n y', top: 2, left: 2 });
  });

  it('gives the empty string for an empty drawing', () => {
    expect(trimmed(new Canvas()).text).toBe('');
  });
});

it('centers each multiline title row independently in display cells', () => {
  expect(centredTitleLines(['Planning notes', '界', '', 'A'], 6)).toEqual([
    'Planning notes',
    '  界',
    '',
    '  A',
  ]);
});

it('keeps zero-width spaces at title boundaries without allocating cells (D646)', () => {
  expect(centredTitleLines(['\u200b界', '\u200b', 'abc\u200bdef'], 4, 4)).toEqual([
    ' \u200b界',
    '\u200b',
    'abc\u200b',
    'def',
  ]);
  expect(centredTitleLines(['\u0301A  ', '\u200d', 'B'], 3)).toEqual(['A', '', ' B']);
});
