import { describe, expect, it } from 'vitest';
import { streamWriter, writeFragment } from '@mermaid-js/core/svg';
import { UNKNOWN_ICON_SIZE, scaledUnknownIcon, unknownIcon } from './unknown-icon.ts';

function renderFragment(fragment: ReturnType<typeof unknownIcon>): string {
  const w = streamWriter();
  w.open('svg');
  writeFragment(w, fragment);
  w.close();
  return w.finish();
}

describe('unknownIcon and scaledUnknownIcon', () => {
  it('draws v12’s 80×80 #087ebf square with a white question mark', () => {
    const svg = renderFragment(unknownIcon());
    expect(UNKNOWN_ICON_SIZE).toBe(80);
    expect(svg).toContain('width="80" height="80" fill="#087ebf"');
    expect(svg).toContain('>?<');
  });

  it('scales the glyph from 80 px to the requested slot size', () => {
    const svg = renderFragment(scaledUnknownIcon(20));
    expect(svg).toContain('<g transform="scale(0.25,0.25)">');
    expect(svg).toContain('width="80" height="80" fill="#087ebf"');
  });
});
