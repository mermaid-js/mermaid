import { describe, expect, it } from 'vitest';
import { usePlayground } from './playground.js';

const samples = [
  { id: 'flowchart', code: 'flowchart TD\nA --> B', typoCode: 'flowchart TD\nA -->' },
  { id: 'sequence', code: 'sequenceDiagram\nA->>B: Hi', typoCode: 'sequenceDiagram\nA->>' },
];

describe('homepage playground', () => {
  it('restores the exact draft even after editing the typo example', () => {
    const editor = usePlayground(samples);
    editor.source.value = 'flowchart LR\nX --> Y';
    editor.toggleTypo();
    expect(editor.source.value).toBe(samples[0]!.typoCode);
    editor.source.value += ' Z';
    editor.toggleTypo();
    expect(editor.source.value).toBe('flowchart LR\nX --> Y');
  });

  it('keeps independent drafts, including empty text, when changing examples', () => {
    const editor = usePlayground(samples);
    editor.source.value = '';
    editor.toggleTypo();
    editor.select(samples[1]!);
    expect(editor.source.value).toBe(samples[1]!.code);
    expect(editor.typoActive.value).toBe(false);
    editor.source.value = 'sequenceDiagram';
    editor.select(samples[0]!);
    expect(editor.source.value).toBe('');
    editor.select(samples[1]!);
    expect(editor.source.value).toBe('sequenceDiagram');
  });
});
