import { readFileSync } from 'node:fs';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';

const fixture = (name: string): string =>
  readFileSync(new URL(`../../../../e2e/diagrams/bowtie/${name}.mmd`, import.meta.url), 'utf8');

describe('Bowtie through the public Mermaid API', () => {
  it.each(['pr-check/notification', 'nightly-check/independent-paths'])(
    'detects and renders %s through the native registry',
    async (name) => {
      const source = fixture(name);
      const mermaid = createMermaid();
      expect(mermaid.detectType(source)).toBe('bowtie');
      const result = await mermaid.render('bowtie-public-api', source);
      expect(result.warnings).toEqual([]);
      expect(result.svg).toContain('mermaid-bowtie');
      expect(result.svg).toContain('data-id="TOP"');
      expect(result.svg).toContain('aria-labelledby=');
      expect(result.svg).toContain('aria-describedby=');
    }
  );

  it.each(['bowtie-beta-extra', 'bowtie-betas'])(
    'rejects the longer header %s at the keyword boundary',
    (header) => {
      expect(() => createMermaid().detectType(`${header}\n`)).toThrow();
    }
  );

  it('rejects a barrier on the wrong side before returning SVG', async () => {
    const source = fixture('pr-check/notification').replace(
      'threatPath T --> P',
      'threatPath T --> M'
    );
    await expect(createMermaid().render('bowtie-invalid-path', source)).rejects.toThrow(
      /preventiveBarrier/
    );
  });
});
