import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { betaSyntaxPages } from './betaDiagrams.js';
import { getDiagramType } from './theme/exampleConfig.js';

const syntaxDir = [
  resolve(process.cwd(), 'syntax'),
  resolve(process.cwd(), 'packages/docs/syntax'),
  resolve(process.cwd(), 'packages/mermaid/src/docs/syntax'),
  resolve(process.cwd(), 'src/docs/syntax'),
].find((candidate) => existsSync(candidate))!;

const diagramTypes = (page: string): string[] => {
  const markdown = readFileSync(join(syntaxDir, `${page}.md`), 'utf8');
  return Array.from(
    markdown.matchAll(/```(?:mermaid-example|mermaid|mermaid-nocode)\n([\S\s]*?)```/g),
    (match) => getDiagramType(match[1] ?? '')
  );
};

const pages = readdirSync(syntaxDir)
  .filter((file) => file.endsWith('.md'))
  .map((file) => file.replace(/\.md$/, ''));

describe('betaSyntaxPages', () => {
  it('lists only existing syntax pages', () => {
    for (const page of betaSyntaxPages) {
      expect(pages).toContain(page);
    }
  });

  it.each(pages)('uses no -beta diagram keywords in %s', (page) => {
    const betaTypes = diagramTypes(page).filter((type) => type.endsWith('-beta'));
    expect(betaTypes).toEqual([]);
  });
});

const betaNotice = /^```warning\n.+ (?:is|are) in beta\. .+\n```$/m;
const stabilityClaim = /experimental diagram|new diagram type|(?:is|are) in \**beta\**/i;

describe('beta notices', () => {
  it.each(pages)('shows the beta notice on %s only if it is beta', (page) => {
    const markdown = readFileSync(join(syntaxDir, `${page}.md`), 'utf8');
    if (betaSyntaxPages.has(page)) {
      expect(markdown).toMatch(betaNotice);
    } else {
      expect(markdown).not.toMatch(stabilityClaim);
    }
  });
});
