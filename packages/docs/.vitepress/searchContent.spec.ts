import { describe, expect, it } from 'vitest';
import { anchorId } from './configReferenceView.js';
import { withSearchContent } from './searchContent.js';

describe('withSearchContent (#9309)', () => {
  it('adds every config key to the reference page, under the id of its card', () => {
    const indexed = withSearchContent('# Configuration Reference\n', 'config/schema-docs/config.md');
    expect(indexed.startsWith('# Configuration Reference\n')).toBe(true);
    for (const key of ['sequence.actorMargin', 'zenuml.actorMargin', 'theme']) {
      expect(indexed).toContain(`\n## \`${key}\` {#${anchorId(key)}}\n`);
    }
  });

  it('adds every gallery example to the gallery page, under the id that opens it', () => {
    const indexed = withSearchContent('# Examples Gallery\n', 'syntax/all-examples.md');
    expect(indexed).toContain('\n## Online Payment Flow {#online-payment-flow}\n');
    // The source of an example is searchable too.
    expect(indexed).toMatch(/\{#basic-pie-chart\}\n\n[^\n]*\n\n```txt\npie\b/);
  });

  it('leaves the other pages as they are', () => {
    expect(withSearchContent('# Flowchart\n', 'syntax/flowchart.md')).toBe('# Flowchart\n');
    expect(withSearchContent('# Flowchart\n', undefined)).toBe('# Flowchart\n');
  });
});
