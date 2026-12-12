// This file should be moved into .vitepress folder once https://github.com/vitest-dev/vitest/issues/2344 is resolved.
// Update https://github.com/mermaid-js/mermaid/blob/18c27c6f1d0537a738cbd95898df301b83c38ffc/packages/mermaid/src/docs.mts#L246 once fixed

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { getRedirect, idRedirectMap, urlRedirectMap } from './redirect.js';

test.each([
  // Old docs, localhost
  ['http://localhost:1234/mermaid/#/flowchart.md', 'syntax/flowchart.html'],
  ['http://localhost/mermaid/#/flowchart.md', 'syntax/flowchart.html'],
  // Old docs, github pages
  ['https://mermaid-js.github.io/mermaid/#/flowchart.md', 'syntax/flowchart.html'], // without dot
  ['https://mermaid-js.github.io/mermaid/#/./flowchart', 'syntax/flowchart.html'], // with dot
  ['https://mermaid-js.github.io/mermaid/#flowchart', 'syntax/flowchart.html'], // without slash
  ['https://mermaid-js.github.io/mermaid/#/flowchart', 'syntax/flowchart.html'], // with slash
  ['https://mermaid-js.github.io/mermaid/#/flowchart.md?id=my-id', 'syntax/flowchart.html#my-id'], // with id
  ['https://mermaid-js.github.io/mermaid/#/./flowchart.md?id=my-id', 'syntax/flowchart.html#my-id'], // with id and dot
  [
    'https://mermaid-js.github.io/mermaid/#/flowchart?another=test&id=my-id&one=more', // with multiple params
    'syntax/flowchart.html#my-id',
  ],
  ['https://mermaid-js.github.io/mermaid/#/n00b-advanced', 'config/configuration.html'], // without .md
  ['https://mermaid-js.github.io/mermaid/#/n00b-advanced.md', 'config/configuration.html'], // with .md

  ['https://mermaid-js.github.io/mermaid/#/n00b-gettingstarted', 'intro/index.html'],
  ['https://mermaid-js.github.io/mermaid/#/n00b-gettingstarted.md', 'intro/index.html'],
  ['https://mermaid-js.github.io/mermaid/#/n00b-overview', 'intro/index.html'],
  ['https://mermaid-js.github.io/mermaid/#/n00b-overview.md', 'intro/index.html'],
  ['https://mermaid-js.github.io/mermaid/#/n00b-syntaxreference', 'intro/syntax-reference.html'],
  ['https://mermaid-js.github.io/mermaid/#/n00b-syntaxreference.md', 'intro/syntax-reference.html'],
  ['https://mermaid-js.github.io/mermaid/#/quickstart', 'intro/index.html'],
  ['https://mermaid-js.github.io/mermaid/#/quickstart.md', 'intro/index.html'],
  [
    'https://mermaid-js.github.io/mermaid/#/flowchart?id=a-node-in-the-form-of-a-circle', // with id, without .md
    'syntax/flowchart.html#a-node-in-the-form-of-a-circle',
  ],
  // Old docs, without base path, new domain
  ['https://mermaid.js.org/#/flowchart.md', 'syntax/flowchart.html'],
  // New docs, without base path, new domain
  ['https://mermaid.js.org/misc/faq.html', 'intro/syntax-reference.html'],
  ['https://mermaid.js.org/syntax/examples.html', 'syntax/all-examples.html'],
  ['https://mermaid.js.org/community/newDiagram.html', 'community/new-diagram.html'],
  [
    'https://mermaid.js.org/community/development.html',
    'community/contributing.html#initial-setup',
  ],
  [
    'https://mermaid.js.org/community/docker-development.html',
    'community/contributing.html#initial-setup',
  ],
  ['https://mermaid.js.org/community/code.html', 'community/contributing.html#contributing-code'],
  [
    'https://mermaid.js.org/community/documentation.html',
    'community/contributing.html#contributing-documentation',
  ],
  [
    'https://mermaid.js.org/misc/faq.html#frequently-asked-questions',
    'intro/syntax-reference.html#frequently-asked-questions',
  ], // with hash
])('should process url %s to %s', (link: string, path: string) => {
  expect(getRedirect(new URL(link))).toBe(path);
});

const generatedDocsDir = [
  resolve(process.cwd()),
  resolve(process.cwd(), 'packages/docs'),
  resolve(process.cwd(), 'docs'),
  resolve(process.cwd(), '../../docs'),
].find((candidate) => existsSync(join(candidate, 'syntax/flowchart.md')))!;

test.each([...Object.values(idRedirectMap), ...Object.values(urlRedirectMap)])(
  'redirect target %s should exist',
  (target: string) => {
    const page = target.split('#')[0].replace(/\.html$/, '');
    expect(existsSync(join(generatedDocsDir, `${page}.md`))).toBe(true);
  }
);

test.each([
  ['https://mermaid.ai/open-source/misc/faq.html', 'intro/syntax-reference.html'],
  ['https://mermaid.ai/open-source/#/flowchart.md?id=my-id', 'syntax/flowchart.html#my-id'],
  ['https://mermaid.ai/open-source/syntax/flowchart.html', undefined],
])('should process url %s under the /open-source/ base to %s', (link: string, path) => {
  expect(getRedirect(new URL(link), '/open-source/')).toBe(path);
});

test.each([
  ['/syntax/flowchart.html#configuration', '/'],
  ['/config/usage#setup', '/'],
  ['/syntax/sequenceDiagram.html#examples', '/'],
  ['/open-source/syntax/flowchart.html#configuration', '/open-source/'],
  ['/open-source/syntax/flowchart#configuration', '/open-source/'],
])('keeps section links on the current documentation page %s', (path, base) => {
  expect(getRedirect(new URL(path, 'https://mermaid.ai'), base)).toBeUndefined();
});

test.each([
  ['/#configuration', '/'],
  ['/mermaid/#configuration', '/'],
  ['/open-source/#configuration', '/open-source/'],
  ['/index.html#/configuration.md', '/'],
])('preserves legacy documentation links at %s', (path, base) => {
  expect(getRedirect(new URL(path, 'https://mermaid.ai'), base)).toBe('config/configuration.html');
});
