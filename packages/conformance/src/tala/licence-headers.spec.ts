// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The TALA folder of the conformance suite may hold MPL-2.0 code (D797): it is private, never
// published, and its graph JSON is a test-only port of TALA's. Every source file here names its
// licence, as in `@mermaid-js/layout-tala`: the MPL-2.0 header for what is ported from TALA, an
// MIT note for the rest. The goldens cannot hold a comment; D797 gives them their licence by
// folder. The same holds for the Go oracle that writes them (`tools/tala-oracle`), the third
// place where MPL-2.0 code may be.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = import.meta.dirname;
const ORACLE = join(ROOT, '../../../../tools/tala-oracle');

const MPL = [
  '// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy',
  '// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.',
];
const MPL_SOURCE =
  /^\/\/ Ported (in part )?from (TALA \(d2 d2layouts\/d2talalayout[^)]*\)|d2 \(lib\/[^)]+\)),(.|\n)*Copyright 2022 Terrastruct Inc\.$/;
const OWN_TEXT = "Mermaid's own code, under the MIT License: see the repository's LICENSE.";
const OWN = `// ${OWN_TEXT}`;
/**
 * A comment line that says the file holds code ported from d2, or names one of d2's test files.
 * The overlays are named `*_test.go.txt`, and put into d2 as `zz_*_test.go`: those are our own.
 */
const PORTED = /Ported (in part )?from (d2|TALA)\b|\b(?!zz_)\w+_test\.go\b(?!\.txt)/;

/** The licence of the files that cannot hold a comment, by folder or name (D797). */
const DATA: readonly [RegExp, string][] = [
  // The oracle's output, and byte copies of TALA's test data (internal/testdata).
  [/^generated\//, 'MPL-2.0'],
  // What the oracle's overlay tests wrote from TALA's runs.
  [/^overlay\/.*\.jsonl?$/, 'MPL-2.0'],
  [/^pins\/[\w-]+\.mmd$/, 'MIT'],
  [/(^|\/)README\.md$/, 'MIT'],
];

/** The oracle's files that cannot hold a comment (D797). */
const ORACLE_DATA: readonly [RegExp, string][] = [
  // Built graphs, one of them the graph of a TALA test.
  [/^built\/.*\.json$/, 'MPL-2.0'],
  // Inputs made from TALA's test data: most authored cases are a TALA case with an edit, one is
  // a TALA input as it is, and a label case is TALA's `simple_container_hierarchy`.
  [/^inputs\/(authored|labels)\/.*\.json$/, 'MPL-2.0'],
  // The oracle's own inputs: the five random ones, the Mermaid adapter's graphs, the hand-made
  // reroute case. None of them equals a d2 test input, as JSON, or has its nodes.
  [/^inputs\/[\w-]+\.json$/, 'MIT'],
  [/^inputs\/mermaid\/[\w-]+\.json$/, 'MIT'],
  [/^cases\/[\w-]+\.json$/, 'MIT'],
  [/^go\.(mod|sum)$/, 'MIT'],
  [/(^|\/)README\.md$/, 'MIT'],
];

function filesUnder(dir: string, root = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path, root) : [relative(root, path)];
  });
}

/** `MPL-2.0` or `MIT`, or why the file names neither. */
function licenceOf(text: string): string {
  const lines = text.split('\n');
  const end = lines.indexOf('');
  const header = end < 1 ? [] : lines.slice(0, end);
  if (header.length === 0 || !header.every((l) => l.startsWith('//')))
    return 'no licence header, or no blank line after it';
  if (header[0] === OWN && header.length === 1)
    return lines.some((l) => /^\s*(\/\/|\/\*|\*)/.test(l) && PORTED.test(l))
      ? 'MIT note on a ported file'
      : 'MIT';
  if (header[0] === MPL[0] && header[1] === MPL[1] && MPL_SOURCE.test(header.slice(2).join('\n')))
    return 'MPL-2.0';
  return 'no licence header';
}

const files = filesUnder(ROOT).sort();
const oracleFiles = filesUnder(ORACLE).sort();

describe('licence headers of the TALA conformance folder (D797)', () => {
  it('every source file names its licence', () => {
    const problems = files
      .filter((f) => f.endsWith('.ts'))
      .map((f) => [f, licenceOf(readFileSync(join(ROOT, f), 'utf8'))] as const)
      .filter(([, licence]) => licence !== 'MPL-2.0' && licence !== 'MIT')
      .map(([f, problem]) => `${f}: ${problem}`);
    expect(problems).toEqual([]);
  });

  it('the graph JSON port is MPL-2.0', () => {
    for (const f of ['deserialize.ts', 'representation.ts', 'serialize.ts'])
      expect(licenceOf(readFileSync(join(ROOT, 'graphjson', f), 'utf8')), f).toBe('MPL-2.0');
  });

  it('every other file has a licence by its folder', () => {
    const unlisted = files.filter(
      (f) => !f.endsWith('.ts') && !DATA.some(([pattern]) => pattern.test(f))
    );
    expect(unlisted).toEqual([]);
  });

  it('tells the headers apart', () => {
    expect(licenceOf(`${OWN}\n\nexport {};\n`)).toBe('MIT');
    expect(licenceOf(`${OWN}\nexport {};\n`)).toBe('no licence header, or no blank line after it');
    expect(licenceOf(`${OWN}\n\n// Ported from d2 lib/geo/box.go.\n`)).toBe(
      'MIT note on a ported file'
    );
    expect(licenceOf(`${OWN}\n\n// Written by overlay/a_test.go.txt.\n`)).toBe('MIT');
    expect(
      licenceOf(
        `${MPL.join('\n')}\n// Ported from TALA (d2 d2layouts/d2talalayout/internal/graphjson/codec.go),\n// Copyright 2022 Terrastruct Inc.\n\nexport {};\n`
      )
    ).toBe('MPL-2.0');
  });
});

describe('licence headers of the TALA oracle (D797)', () => {
  /** The oracle's sources: Go, the overlay tests (Go kept as `.go.txt`) and one Python script. */
  const isSource = (f: string) => /\.(go|go\.txt|py)$/.test(f);

  /** As `licenceOf`, for a Go or Python file. */
  function oracleLicenceOf(path: string, text: string): string {
    if (path.endsWith('.py'))
      return text.startsWith(`# ${OWN_TEXT}\n\n`)
        ? 'MIT'
        : 'no licence header, or no blank line after it';
    return licenceOf(text);
  }

  it('every source file names its licence', () => {
    const problems = oracleFiles
      .filter(isSource)
      .map((f) => [f, oracleLicenceOf(f, readFileSync(join(ORACLE, f), 'utf8'))] as const)
      .filter(([, licence]) => licence !== 'MPL-2.0' && licence !== 'MIT')
      .map(([f, problem]) => `${f}: ${problem}`);
    expect(problems).toEqual([]);
  });

  it('the files with code taken from TALA or D2 are MPL-2.0', () => {
    for (const f of [
      '_inject/engine_oracle.go',
      '_inject/main.go',
      '_inject/placement_oracle.go',
      '_inject/root_oracle.go',
      '_inject/routing_oracle.go',
      'overlay/packing_ordering_test.go.txt',
      'overlay/packing_pins_test.go.txt',
      'overlay/preprocess_work_test.go.txt',
      'overlay/selection_differential_test.go.txt',
      'vectors/shape.go',
    ])
      expect(oracleLicenceOf(f, readFileSync(join(ORACLE, f), 'utf8')), f).toBe('MPL-2.0');
  });

  it('every other file has a licence by its folder', () => {
    const unlisted = oracleFiles.filter(
      (f) => !isSource(f) && !ORACLE_DATA.some(([pattern]) => pattern.test(f))
    );
    expect(unlisted).toEqual([]);
  });
});
