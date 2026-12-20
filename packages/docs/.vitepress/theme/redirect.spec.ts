// This file should be moved into .vitepress folder once https://github.com/vitest-dev/vitest/issues/2344 is resolved.
// Update https://github.com/mermaid-js/mermaid/blob/18c27c6f1d0537a738cbd95898df301b83c38ffc/packages/mermaid/src/docs.mts#L246 once fixed

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import {
  anchorRedirectMap,
  getRedirect,
  idRedirectMap,
  removedSchemaDocPages,
  urlRedirectMap,
} from './redirect.js';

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
  [
    // A target that names its own section drops the old page's anchor.
    'https://mermaid.js.org/config/accessibility.html#accessible-title-and-description',
    'intro/syntax-reference.html#accessibility',
  ],
])('should process url %s to %s', (link: string, path: string) => {
  expect(getRedirect(new URL(link))).toBe(path);
});

const generatedDocsDir = [
  resolve(process.cwd()),
  resolve(process.cwd(), 'packages/docs'),
  resolve(process.cwd(), 'docs'),
  resolve(process.cwd(), '../../docs'),
].find((candidate) => existsSync(join(candidate, 'syntax/flowchart.md')))!;

/** The id VitePress gives a heading: its `{#id}`, or a slug of its text. */
const headingId = (heading: string): string => {
  const explicit = /\{#([^}]+)\}\s*$/.exec(heading)?.[1];
  if (explicit) {
    return explicit;
  }
  const slug = heading
    .replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'<>,.?/]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return /^\d/.test(slug) ? `_${slug}` : slug;
};

const pageAnchors = (page: string): Set<string> => {
  const source = readFileSync(join(generatedDocsDir, `${page}.md`), 'utf8');
  return new Set([...source.matchAll(/^#{1,6}\s+(.*)$/gm)].map(([, heading = '']) => headingId(heading)));
};

const anchorTargets = Object.values(anchorRedirectMap).flatMap((anchors) => Object.values(anchors));

test.each([
  ...Object.values(idRedirectMap),
  ...Object.values(urlRedirectMap),
  ...anchorTargets,
])('redirect target %s should exist, with its section', (target: string) => {
  const [path = '', fragment] = target.split('#');
  const page = path.replace(/\.html$/, '');
  expect(existsSync(join(generatedDocsDir, `${page}.md`))).toBe(true);
  if (fragment !== undefined) {
    expect([...pageAnchors(page)]).toContain(fragment);
  }
});

test.each([
  // A section of a removed page that moved to another page than the rest of it (#9309).
  ['/intro/installation.html#three-ways-to-render', 'config/usage.html#browser-rendering'],
  ['/intro/installation#three-ways-to-render', 'config/usage.html#browser-rendering'],
  // The same link after the host has answered with an HTTP redirect: browsers keep the fragment.
  ['/config/packages.html#three-ways-to-render', 'config/usage.html#browser-rendering'],
  ['/config/packages#three-ways-to-render', 'config/usage.html#browser-rendering'],
  ['/intro/installation.html#using-mermaid-from-a-cdn', 'config/packages.html#cdn-entry-points'],
  // Sections the new page has stay where they are.
  ['/intro/installation.html#using-mermaid-js-mermaid-max', 'config/packages.html#using-mermaid-js-mermaid-max'],
  ['/config/packages.html#cdn-entry-points', undefined],
  ['/config/packages.html', undefined],
])('sends the moved section %s to %s', (path, expected) => {
  expect(getRedirect(new URL(path, 'https://mermaid.js.org'))).toBe(expected);
});

test.each(
  Object.entries(anchorRedirectMap).flatMap(([oldPage, anchors]) =>
    Object.keys(anchors).map((anchor) => [oldPage, anchor])
  )
)('moved section %s#%s is not a section of the page that replaced it', (oldPage, anchor) => {
  const replacement = (urlRedirectMap[`${oldPage}.html`] ?? '').replace(/(\.html)?(#.*)?$/, '');
  expect([...pageAnchors(replacement)]).not.toContain(anchor);
});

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

test.each([
  ['/community/e2e-tests.html', 'community/testing.html'],
  ['/community/e2e-tests', 'community/testing.html'],
  ['/community/new-diagram-jison.html', 'community/new-diagram-parser.html'],
  ['/community/new-diagram-jison', 'community/new-diagram-parser.html'],
  ['/config/8.6.0_docs', 'intro/index.html'],
  ['/intro/examples', 'syntax/all-examples.html'],
  ['/config/setup/mermaid/interfaces/MermaidConfig.html', 'config/usage.html'],
  ['/config/setup/config/functions/setConfig', 'config/usage.html'],
  ['/config/setup/defaultConfig/README.html', 'config/usage.html'],
  ['/config/schema-docs/config-defs.html', 'config/schema-docs/config.html'],
  [
    '/config/schema-docs/config-defs-flowchart-diagram-config.html',
    'config/schema-docs/config.html',
  ],
  ['/config/schema-docs/config-defs-sankeylinkcolor-metaenum', 'config/schema-docs/config.html'],
  ['/config/schema-docs/config-defs-grid-layout-config.html', undefined],
  ['/config/schema-docs/config.html', undefined],
])('redirects removed v12 page %s to %s', (path, expected) => {
  expect(getRedirect(new URL(path, 'https://mermaid.js.org'))).toBe(expected);
});

test.each([
  ...Object.keys(urlRedirectMap),
  ...removedSchemaDocPages.map((page) => `/config/schema-docs/${page}`),
])('redirect source %s should not shadow an existing page', (source: string) => {
  const page = source.replace(/^\//, '').replace(/\.html$/, '');
  expect(existsSync(join(generatedDocsDir, `${page}.md`))).toBe(false);
});
