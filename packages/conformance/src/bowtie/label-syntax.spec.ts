import { describe, expect, it } from 'vitest';
import { fixture, renderLabels } from '../label-syntax.ts';

const SOURCE = fixture('bowtie/nightly-check/label-syntax.mmd');
const TWIN = fixture('bowtie/nightly-check/label-syntax-compat.mmd');

describe('Bowtie labels by the shared label rule', () => {
  it('draws plain labels literally, reads quoted markdown and tags, and warns once', async () => {
    const { flat, codes } = await renderLabels(SOURCE);
    expect(codes).toEqual(['MARKDOWN_NOT_READ']);
    expect(flat).toEqual(
      expect.arrayContaining([
        'title **bold** _ital_',
        'hazard **bold** _ital_',
        'top <b>bold</b> <i>ital</i>',
        'threat a `code` b',
        'preventive <b>bold</b> <i>ital</i> next H2O',
        'mitigative one two',
        'consequence **bold** _ital_',
      ])
    );
  });

  it('reads the same labels as markdown with the compatibility setting', async () => {
    const { flat, codes } = await renderLabels(TWIN);
    expect(codes).toEqual([]);
    expect(flat).toEqual(
      expect.arrayContaining([
        'title <b>bold</b> <i>ital</i>',
        'hazard <b>bold</b> <i>ital</i>',
        'top <b>bold</b> <i>ital</i>',
        'threat a <code>code</code> b',
        'preventive <b>bold</b> <i>ital</i> next H2O',
        'mitigative one two',
        'consequence <b>bold</b> <i>ital</i>',
      ])
    );
  });

  it('retains a decoded JSON newline as a measured line break', async () => {
    const { texts } = await renderLabels(SOURCE);
    expect(texts.find((text) => text.flat === 'mitigative one two')?.lines).toEqual([
      'mitigative one',
      'two',
    ]);
  });

  it('distinguishes a quoted markdown title from a bare backtick title', async () => {
    const quoted = SOURCE.replace('title title **bold** _ital_', 'title "`title **bold** _ital_`"');
    const bare = SOURCE.replace('title title **bold** _ital_', 'title `title **bold** _ital_`');
    expect((await renderLabels(quoted)).flat).toContain('title <b>bold</b> <i>ital</i>');
    expect((await renderLabels(bare)).flat).toContain('`title **bold** _ital_`');
  });
});
