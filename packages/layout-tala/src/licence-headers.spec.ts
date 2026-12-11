// Mermaid's own code, under the MIT License: see the NOTICE file.

// Every file of the package says which licence covers it (D818): MPL-2.0 for what is ported from
// TALA and D2, BSD-3-Clause for what is ported from Go's standard library, MIT for Mermaid's own
// code. A new file without one of the three headers fails here, and so does an MIT note on a
// file whose comments say it is ported. The headers must also survive the build: tsc keeps a
// file's first comment only when a blank line parts it from the code (D818).
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');

const MPL = [
  '// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy',
  '// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.',
];
/** The attribution after Exhibit A, on one line or more. */
const MPL_SOURCE =
  /^\/\/ Ported from (TALA \(d2 d2layouts\/d2talalayout[^)]*\)|d2 \(lib\/[^)]+\)),(.|\n)*Copyright 2022 Terrastruct Inc\.$/;
/** Go's copyright line, with the years of the Go files the port comes from. */
const GO_COPYRIGHT = /^\/\/ Copyright \d{4}((, |-)\d{4})* The Go Authors\. All rights reserved\.$/;
const GO_LICENCE =
  '// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.';
const OWN = "Mermaid's own code, under the MIT License: see the NOTICE file.";

/** The notices Go keeps in the files these port (D818): each must stay, word for word. */
const GO_NOTICES: Readonly<Record<string, readonly string[]>> = {
  'src/go-math/exp.ts': [
    'Copyright (C) 2004 by Sun Microsystems, Inc. All rights reserved.',
    '// software is freely granted, provided that this notice\n// is preserved.',
  ],
  'src/go-math/log.ts': [
    'Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.',
    '// software is freely granted, provided that this notice\n// is preserved.',
  ],
  'src/go-math/atan.ts': [
    'Copyright 1984, 1987, 1989, 1992, 2000 by Stephen L. Moshier',
    'What you see here may be used freely but it comes with no support or',
  ],
  'src/go-math/sin.ts': [
    'Copyright 1984, 1987, 1989, 1992, 2000 by Stephen L. Moshier',
    'What you see here may be used freely but it comes with no support or',
  ],
};

/** Files that cannot hold a comment, with the licence D818 gives them. */
const DATA: Readonly<Record<string, 'MPL-2.0'>> = {
  // Written by the Go oracle from TALA's own run (tools/tala-oracle/overlay).
  'src/engine/discovery-differential.json': 'MPL-2.0',
  // The fingerprints of the graphs of a TALA test, `TestPackCandidateOrderingMatchesPlainLoop`.
  'src/packing/testing/go-ordering-graphs.txt': 'MPL-2.0',
};

/** A comment line that says the file holds ported code. */
const PORTED = /Ported from (d2|Go|TALA)\b|_test\.go\b(?!\.txt)/;
const isComment = (line: string) => /^\s*(\/\/|\/\*|\*)/.test(line);

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [relative(ROOT, path)];
  });
}

/** The header block: the comment lines before the first blank line. */
function headerOf(lines: readonly string[]): string[] | undefined {
  const end = lines.indexOf('');
  return end < 1 || !lines.slice(0, end).every((l) => l.startsWith('//'))
    ? undefined
    : lines.slice(0, end);
}

/** The licence a file's header names (`MPL-2.0`, `BSD-3-Clause`, `MIT`), or why it names none. */
function licenceOf(path: string, text: string): string {
  const lines = text.split('\n');
  if (path.endsWith('.yaml')) return lines[0] === `# ${OWN}` ? 'MIT' : 'no MIT note';
  const header = headerOf(lines);
  if (header === undefined) return 'no licence header, or no blank line after it';
  if (header[0] === `// ${OWN}`) {
    if (header.length > 1) return 'MIT note with more lines before the blank line';
    return lines.some((l) => isComment(l) && PORTED.test(l)) ? 'MIT note on a ported file' : 'MIT';
  }
  if (GO_COPYRIGHT.test(header[0] ?? '') && header[1] === GO_LICENCE) {
    const block = header.join('\n');
    const missing = (GO_NOTICES[path] ?? []).filter((n) => !block.includes(n));
    if (missing.length > 0) return `Go header without Go's notice "${missing[0]}"`;
    return lines
      .slice(header.length, header.length + 5)
      .join(' ')
      .includes('Go 1.27.4')
      ? 'BSD-3-Clause'
      : 'Go header, no Go source';
  }
  if (header[0] === MPL[0] && header[1] === MPL[1])
    return MPL_SOURCE.test(header.slice(2).join('\n')) ? 'MPL-2.0' : 'MPL header, no TALA source';
  return 'no licence header';
}

const files = [...filesUnder(join(ROOT, 'src')), ...filesUnder(join(ROOT, 'schema'))].sort();
const headed = files.filter((f) => !(f in DATA));
const LICENCES: ReadonlySet<string> = new Set(['MPL-2.0', 'BSD-3-Clause', 'MIT']);

/** The build's compiler options, for one file at a time (the package is `isolatedModules`). */
function buildOptions(): ts.CompilerOptions {
  const path = join(ROOT, 'tsconfig.build.json');
  const config = ts.readConfigFile(path, (p) => ts.sys.readFile(p));
  const options = ts.parseJsonConfigFileContent(
    config.config,
    ts.sys,
    ROOT,
    undefined,
    path
  ).options;
  // One file alone cannot see `"type": "module"`, which makes `nodenext` emit ES modules.
  return { ...options, module: ts.ModuleKind.ESNext };
}

describe('licence headers (D818)', () => {
  it('every source file names its licence', () => {
    const problems = headed
      .map((f) => [f, licenceOf(f, readFileSync(join(ROOT, f), 'utf8'))] as const)
      .filter(([, licence]) => !LICENCES.has(licence))
      .map(([f, problem]) => `${f}: ${problem}`);
    expect(problems).toEqual([]);
  });

  it('every built file keeps its header', () => {
    const options = buildOptions();
    const lost = headed
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'))
      .filter((f) => {
        const text = readFileSync(join(ROOT, f), 'utf8');
        const out = ts.transpileModule(text, { compilerOptions: options, fileName: f }).outputText;
        return out.split('\n')[0] !== text.split('\n')[0];
      });
    expect(lost).toEqual([]);
  });

  it('a file that cannot hold a header is listed with its licence', () => {
    expect(files.filter((f) => !/\.(ts|yaml)$/.test(f) && !(f in DATA))).toEqual([]);
    for (const f of Object.keys(DATA)) expect(files).toContain(f);
  });

  it('the files beside src and schema are listed with their licence', () => {
    /** The package's own files outside `src` and `schema` (D818). */
    const PACKAGE_FILES: Readonly<Record<string, string>> = {
      LICENSE: 'the MPL-2.0 text',
      NOTICE: 'the notices of all three licences',
      'README.md': 'MIT',
      'package.json': 'MIT',
      'tsconfig.json': 'MIT',
      'tsconfig.build.json': 'MIT',
      'tsconfig.src.json': 'MIT',
    };
    const beside = readdirSync(ROOT, { withFileTypes: true })
      .filter((e) => !['src', 'schema', 'node_modules', 'dist'].includes(e.name))
      .map((e) => (e.isDirectory() ? `${e.name}/` : e.name));
    expect(beside.filter((f) => !(f in PACKAGE_FILES)).sort()).toEqual([]);
  });

  it('the engine chunk keeps one notice of the licences and the source', () => {
    const engine = readFileSync(join(ROOT, 'src/adapter/engine.ts'), 'utf8');
    const banner = /\/\*![^]*?\*\//.exec(engine)?.[0] ?? '';
    expect(banner).toContain('MPL-2.0 AND BSD-3-Clause AND MIT');
    expect(banner).toContain('Terrastruct Inc.');
    expect(banner).toContain('The Go Authors');
    expect(banner).toContain('https://github.com/mermaid-js/mermaid/tree/');
  });

  it('tells each header apart, and fails a file without one', () => {
    const mpl = (source: string) => `${MPL.join('\n')}\n${source}\n\nexport {};\n`;
    const go = (year: string, rest = '') =>
      `// Copyright ${year} The Go Authors. All rights reserved.\n${GO_LICENCE}\n${rest}\n// Ported from Go 1.27.4 src/math/pow.go.\n`;
    const cases: [string, string, string][] = [
      [
        'a.ts',
        mpl(
          '// Ported from TALA (d2 d2layouts/d2talalayout/layout.go), Copyright 2022 Terrastruct Inc.'
        ),
        'MPL-2.0',
      ],
      [
        'a.ts',
        mpl('// Ported from d2 (lib/geo/point.go),\n// Copyright 2022 Terrastruct Inc.'),
        'MPL-2.0',
      ],
      [
        'a.ts',
        mpl(
          '// Ported from TALA (d2 d2layouts/d2talalayout/a_test.go and\n// b_test.go), Copyright 2022 Terrastruct Inc.'
        ),
        'MPL-2.0',
      ],
      ['a.ts', `${MPL.join('\n')}\n\nexport {};\n`, 'MPL header, no TALA source'],
      ['a.ts', go('2009-2010'), 'BSD-3-Clause'],
      ['a.ts', go('2009, 2017, 2023'), 'BSD-3-Clause'],
      ['a.ts', go('20O9'), 'no licence header'],
      [
        'src/go-math/exp.ts',
        go('2009'),
        'Go header without Go\'s notice "Copyright (C) 2004 by Sun Microsystems, Inc. All rights reserved."',
      ],
      ['a.ts', `// ${OWN}\n\nexport {};\n`, 'MIT'],
      ['a.ts', `// ${OWN}\nexport {};\n`, 'no licence header, or no blank line after it'],
      ['a.ts', `// ${OWN}\n\n// Ported from TALA (layout.go).\n`, 'MIT note on a ported file'],
      ['a.ts', `// ${OWN}\n\n/**\n * Go's helper (a_test.go).\n */\n`, 'MIT note on a ported file'],
      ['a.ts', '// Ported from d2 lib/geo/box.go.\n\nexport {};\n', 'no licence header'],
      ['a.yaml', 'x: 1\n', 'no MIT note'],
    ];
    for (const [path, text, want] of cases) expect(licenceOf(path, text), text).toBe(want);
  });
});
