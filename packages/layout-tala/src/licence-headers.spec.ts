// Mermaid's own code, under the MIT License: see the NOTICE file.
// Every file of the package says which licence covers it (D797): MPL-2.0 for what is ported from
// TALA and D2, BSD-3-Clause for what is ported from Go's standard library, MIT for Mermaid's own
// code. A new file without one of the three headers fails here, and so does a header that does
// not match the file's own "Ported from" line.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');

const MPL = [
  '// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy',
  '// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.',
];
/** The line after Exhibit A, on one line or broken after its comma. */
const MPL_SOURCE =
  /^\/\/ Ported from (TALA \(d2 d2layouts\/d2talalayout[\w./-]*\)|d2 \(lib\/[\w./-]+\)),( |\n\/\/ )Copyright 2022 Terrastruct Inc\.$/;
const GO = [
  '// Copyright 2009 The Go Authors. All rights reserved.',
  '// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.',
];
const OWN = "Mermaid's own code, under the MIT License: see the NOTICE file.";

/** Files that cannot hold a comment, with the licence D797 gives them. */
const DATA: Readonly<Record<string, 'MPL-2.0'>> = {
  // Written by the Go oracle from TALA's own run (tools/tala-oracle/overlay).
  'src/engine/discovery-differential.json': 'MPL-2.0',
  // The fingerprints of Go's `TestPackCandidateOrderingMatchesPlainLoop` graphs.
  'src/packing/testing/go-ordering-graphs.txt': 'MPL-2.0',
};

/** Written by `pnpm gen:config` from the schema, which carries the header. */
const GENERATED = 'src/generated/';

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [relative(ROOT, path)];
  });
}

/** The licence a file's header names (`MPL-2.0`, `BSD-3-Clause`, `MIT`), or why it names none. */
function licenceOf(path: string, text: string): string {
  const lines = text.split('\n');
  if (path.endsWith('.yaml')) return lines[0] === `# ${OWN}` ? 'MIT' : 'no MIT note';
  if (lines[0] === `// ${OWN}`) {
    // A file that says it is ported is not Mermaid's own.
    const rest = lines.slice(1).filter((l) => l.startsWith('//'));
    return rest.some((l) => /Ported from (d2|Go)\b/.test(l)) ? 'MIT note on a ported file' : 'MIT';
  }
  if (lines[0] === GO[0] && lines[1] === GO[1])
    return lines.slice(2, 4).join(' ').includes('Go 1.27.4')
      ? 'BSD-3-Clause'
      : 'Go header, no Go source';
  if (lines[0] === MPL[0] && lines[1] === MPL[1]) {
    const one = lines[2] ?? '';
    const two = `${one}\n${lines[3] ?? ''}`;
    return MPL_SOURCE.test(one) || MPL_SOURCE.test(two) ? 'MPL-2.0' : 'MPL header, no TALA source';
  }
  return 'no licence header';
}

const files = [...filesUnder(join(ROOT, 'src')), ...filesUnder(join(ROOT, 'schema'))].sort();

describe('licence headers (D797)', () => {
  it('every source file names its licence', () => {
    const problems = files
      .filter((f) => !f.startsWith(GENERATED) && !(f in DATA))
      .map((f) => [f, licenceOf(f, readFileSync(join(ROOT, f), 'utf8'))] as const)
      .filter(([, licence]) => !['MPL-2.0', 'BSD-3-Clause', 'MIT'].includes(licence))
      .map(([f, problem]) => `${f}: ${problem}`);
    expect(problems).toEqual([]);
  });

  it('a file that cannot hold a header is listed with its licence', () => {
    const unlisted = files.filter(
      (f) => !/\.(ts|yaml)$/.test(f) && !f.startsWith(GENERATED) && !(f in DATA)
    );
    expect(unlisted).toEqual([]);
    for (const f of Object.keys(DATA)) expect(files).toContain(f);
  });

  it('tells each header apart, and fails a file without one', () => {
    expect(
      licenceOf(
        'a.ts',
        `${MPL.join('\n')}\n// Ported from TALA (d2 d2layouts/d2talalayout/layout.go), Copyright 2022 Terrastruct Inc.\n`
      )
    ).toBe('MPL-2.0');
    expect(
      licenceOf(
        'a.ts',
        `${MPL.join('\n')}\n// Ported from d2 (lib/geo/point.go),\n// Copyright 2022 Terrastruct Inc.\n`
      )
    ).toBe('MPL-2.0');
    expect(licenceOf('a.ts', `${MPL.join('\n')}\nexport {};\n`)).toBe('MPL header, no TALA source');
    expect(licenceOf('a.ts', `${GO.join('\n')}\n// Ported from Go 1.27.4 src/math/pow.go.\n`)).toBe(
      'BSD-3-Clause'
    );
    expect(licenceOf('a.ts', `// ${OWN}\nexport {};\n`)).toBe('MIT');
    expect(licenceOf('a.ts', `// ${OWN}\n// Ported from d2 lib/geo/box.go.\n`)).toBe(
      'MIT note on a ported file'
    );
    expect(licenceOf('a.ts', '// Ported from d2 lib/geo/box.go.\nexport {};\n')).toBe(
      'no licence header'
    );
    expect(licenceOf('a.yaml', 'x: 1\n')).toBe('no MIT note');
  });
});
