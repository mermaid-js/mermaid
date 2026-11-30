import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MermaidConfig } from '../../config.type.js';
import { mermaidAPI } from '../../mermaidAPI.js';

const diagram = `sequenceDiagram
  participant Alice
  participant Bob
  Alice->>Bob: Message
  Note right of Bob: Note`;

const originalGetBBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');

beforeAll(() => {
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 100, height: 20 }),
  });
});

afterAll(() => {
  if (originalGetBBox) {
    Object.defineProperty(SVGElement.prototype, 'getBBox', originalGetBBox);
  } else {
    Reflect.deleteProperty(SVGElement.prototype, 'getBBox');
  }
});

const readFontSizes = async (text = diagram) => {
  const { svg } = await mermaidAPI.render('font-size-test', text);
  const container = document.createElement('div');
  container.innerHTML = svg;
  return ['text.actor', '.messageText', '.noteText'].map(
    (selector) => container.querySelector<SVGElement>(selector)?.style.fontSize
  );
};

const renderFontSizes = async (config: MermaidConfig) => {
  mermaidAPI.initialize(config);
  return readFontSizes();
};

describe('sequence font sizes', () => {
  it('uses the individual font sizes', async () => {
    expect(
      await renderFontSizes({
        sequence: { actorFontSize: 24, messageFontSize: 20, noteFontSize: 12 },
      })
    ).toEqual(['24px', '20px', '12px']);
  });

  it('keeps the global font size when no individual size is set', async () => {
    expect(await renderFontSizes({ fontSize: 22 })).toEqual(['22px', '22px', '22px']);
  });

  it('uses the default font size for the remaining labels', async () => {
    expect(await renderFontSizes({ sequence: { noteFontSize: 12 } })).toEqual([
      '16px',
      '16px',
      '12px',
    ]);
  });

  it('keeps an explicit global size as an override', async () => {
    expect(await renderFontSizes({ fontSize: 22, sequence: { noteFontSize: 12 } })).toEqual([
      '22px',
      '22px',
      '22px',
    ]);
  });

  it('uses font sizes from frontmatter without leaking them to the next diagram', async () => {
    mermaidAPI.initialize({ sequence: { noteFontSize: 12 } });
    expect(
      await readFontSizes(`---
config:
  sequence:
    actorFontSize: 24
    noteFontSize: 10
---
${diagram}`)
    ).toEqual(['24px', '16px', '10px']);
    expect(await readFontSizes()).toEqual(['16px', '16px', '12px']);
  });

  it('uses font sizes from an init directive', async () => {
    mermaidAPI.initialize({ sequence: { noteFontSize: 12 } });
    expect(
      await readFontSizes(`%%{init: {"sequence": {"messageFontSize": 20}}}%%\n${diagram}`)
    ).toEqual(['16px', '20px', '12px']);
  });

  it('accepts individual sizes with CSS units', async () => {
    expect(await renderFontSizes({ sequence: { noteFontSize: '12px' } })).toEqual([
      '16px',
      '16px',
      '12px',
    ]);
  });

  it('keeps the default size when nothing is configured', async () => {
    expect(await renderFontSizes({})).toEqual(['16px', '16px', '16px']);
  });
});
