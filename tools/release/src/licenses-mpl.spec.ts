import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkLicenses } from './licenses.ts';

// cspell:ignore Terrastruct Moshier

const REPO = join(import.meta.dirname, '..', '..', '..');

/** Writes `files` (path → content) under a fresh directory and returns it. */
function workspace(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'licenses-mpl-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

const EXHIBIT_A =
  '// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy\n' +
  '// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.\n';
const MPL_FILE = `${EXHIBIT_A}// Ported from TALA (d2 d2layouts/d2talalayout/layout.go), Copyright 2022 Terrastruct Inc.\n\nexport {};\n`;
/** Mozilla's own boilerplate, which wraps inside the licence's name. */
const MOZILLA_WRAPPED =
  '/* This Source Code Form is subject to the terms of the Mozilla Public\n * License, v. 2.0. If a copy of the MPL was not distributed with this\n * file, You can obtain one at http://mozilla.org/MPL/2.0/. */\nexport {};\n';
const SPDX_ONLY = '// SPDX-License-Identifier: MPL-2.0\nexport {};\n';

/** `@mermaid-js/layout-tala` as D818 has it: private, MPL code, LICENSE and NOTICE shipped. */
const tala = (manifest: object = {}): Record<string, string> => ({
  'packages/layout-tala/package.json': JSON.stringify({
    name: '@mermaid-js/layout-tala',
    private: true,
    license: 'MPL-2.0 AND BSD-3-Clause AND MIT',
    files: ['dist', 'LICENSE', 'NOTICE'],
    ...manifest,
  }),
  'packages/layout-tala/LICENSE': readFileSync(join(REPO, 'packages/layout-tala/LICENSE'), 'utf8'),
  'packages/layout-tala/NOTICE': readFileSync(join(REPO, 'packages/layout-tala/NOTICE'), 'utf8'),
  'packages/layout-tala/src/layout.ts': MPL_FILE,
  'packages/conformance/package.json': JSON.stringify({ name: 'conformance', private: true }),
  'packages/conformance/src/tala/graphjson/codec.ts': MPL_FILE,
  'tools/tala-oracle/_inject/main.go': MPL_FILE.replaceAll('export {};', 'package main'),
});

const OUTSIDE =
  'is allowed only in packages/layout-tala, packages/conformance/src/tala, tools/tala-oracle (D818)';
const code = (path: string) => `${path}: MPL-2.0 code ${OUTSIDE}`;

describe('MPL-2.0 in layout-tala, conformance/src/tala and tools/tala-oracle only (D818)', () => {
  it('passes for the three places, with the package licence, LICENSE and NOTICE', () => {
    expect(checkLicenses(workspace(tala()))).toEqual([]);
  });

  it('fails MPL-2.0 code anywhere else: other packages, the rest of conformance, tools, e2e, the root', () => {
    const root = workspace({
      ...tala(),
      'packages/layout-elk/package.json': JSON.stringify({ name: '@mermaid-js/layout-elk' }),
      'packages/layout-elk/src/a.ts': MPL_FILE,
      'packages/conformance/src/flowchart/b.spec.ts': MPL_FILE,
      'packages/conformance/src/talapin/c.ts': MPL_FILE,
      'packages/layout-tala-extra/src/d.ts': MPL_FILE,
      'packages/core/src/generated/e.ts': MPL_FILE,
      'tools/f.ts': MPL_FILE,
      'tools/x/g.go': MPL_FILE,
      'tools/tala-oracle-extra/j.go': MPL_FILE,
      'tools/release/src/k.ts': MPL_FILE,
      'e2e/h.ts': MPL_FILE,
      'scripts/i.mjs': MPL_FILE,
    });
    expect(checkLicenses(root)).toEqual(
      [
        'e2e/h.ts',
        'packages/conformance/src/flowchart/b.spec.ts',
        'packages/conformance/src/talapin/c.ts',
        'packages/core/src/generated/e.ts',
        'packages/layout-elk/src/a.ts',
        'packages/layout-tala-extra/src/d.ts',
        'scripts/i.mjs',
        'tools/f.ts',
        'tools/release/src/k.ts',
        'tools/tala-oracle-extra/j.go',
        'tools/x/g.go',
      ].map(code)
    );
  });

  it('finds the notice however it is written, and in every kind of source file', () => {
    const root = workspace({
      ...tala(),
      'packages/core/src/wrapped.ts': MOZILLA_WRAPPED,
      'packages/core/src/spdx.tsx': SPDX_ONLY,
      'packages/core/src/strict.cjs': `'use strict';\n${MPL_FILE}`,
      'packages/core/src/bang.mts': `#!/usr/bin/env node\n${MPL_FILE}`,
      'packages/core/src/fine.ts':
        '// MIT. Not the MPL: mentions of it in code are fine.\nconst mpl = "MPL-2.0";\n',
    });
    expect(checkLicenses(root)).toEqual(
      [
        'packages/core/src/bang.mts',
        'packages/core/src/spdx.tsx',
        'packages/core/src/strict.cjs',
        'packages/core/src/wrapped.ts',
      ].map(code)
    );
  });

  it('fails a licence field that names the MPL in any form, outside the package', () => {
    const root = workspace({
      ...tala(),
      'packages/core/package.json': JSON.stringify({ name: 'core', license: 'mpl-2.0' }),
      'packages/conformance/package.json': JSON.stringify({
        name: 'c',
        license: { type: 'MPL-2.0' },
      }),
      'packages/a/sub/package.json': JSON.stringify({ name: 's', license: 'MIT OR MPL-2.0' }),
    });
    expect(checkLicenses(root)).toEqual([
      `packages/a/sub/package.json: MPL-2.0 ${OUTSIDE}`,
      `packages/conformance/package.json: MPL-2.0 ${OUTSIDE}`,
      `packages/core/package.json: MPL-2.0 ${OUTSIDE}`,
    ]);
  });

  it('finds the notice below the first line of code, in Go kept as .go.txt, Python and shell', () => {
    const root = workspace({
      ...tala(),
      'tools/x/after-package.go': `package x\n\n${MPL_FILE}`,
      'tools/x/after-import.ts': `import { a } from './a.ts';\n${MPL_FILE}`,
      'tools/x/overlay_test.go.txt': MPL_FILE,
      'tools/x/script.py': '# SPDX-License-Identifier: MPL-2.0\nprint(1)\n',
      'tools/x/run.sh':
        '#!/bin/sh\n# This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.\n',
      'tools/x/mit.sh': '#!/bin/sh\n# SPDX-License-Identifier: MIT\n# Not the MPL.\n',
    });
    expect(checkLicenses(root)).toEqual(
      [
        'tools/x/after-import.ts',
        'tools/x/after-package.go',
        'tools/x/overlay_test.go.txt',
        'tools/x/run.sh',
        'tools/x/script.py',
      ].map(code)
    );
  });

  it('looks in dist and dot folders, and skips another checkout', () => {
    const root = workspace({
      ...tala(),
      'packages/core/dist/a.js': MPL_FILE,
      '.github/scripts/b.mjs': MPL_FILE,
      '.claude/worktrees/other/.git': 'gitdir: elsewhere\n',
      '.claude/worktrees/other/packages/core/src/c.ts': MPL_FILE,
    });
    expect(checkLicenses(root)).toEqual(
      ['.github/scripts/b.mjs', 'packages/core/dist/a.js'].map(code)
    );
  });

  it("fails the licence's full name and the legacy licenses field outside the package", () => {
    const root = workspace({
      ...tala(),
      'packages/a/package.json': JSON.stringify({
        name: 'a',
        license: 'Mozilla Public License 2.0',
      }),
      'packages/b/package.json': JSON.stringify({ name: 'b', licenses: [{ type: 'MPL-2.0' }] }),
    });
    expect(checkLicenses(root)).toEqual([
      `packages/a/package.json: MPL-2.0 ${OUTSIDE}`,
      `packages/b/package.json: MPL-2.0 ${OUTSIDE}`,
    ]);
  });

  it('fails the package folder without its package.json', () => {
    const files = tala();
    delete files['packages/layout-tala/package.json'];
    expect(checkLicenses(workspace(files))).toEqual([
      'packages/layout-tala: has no package.json (D818)',
    ]);
  });

  it('does not take a symlink to an allowed place for the place', () => {
    const root = workspace(tala());
    // A directory junction works on Windows without the privilege to create symlinks.
    symlinkSync(join(root, 'packages/layout-tala'), join(root, 'packages/alias'), 'junction');
    expect(checkLicenses(root)).toEqual([
      `packages/alias/package.json: MPL-2.0 ${OUTSIDE}`,
      code('packages/alias/src/layout.ts'),
    ]);
  });

  it('fails layout-tala without its licence expression, the full LICENSE or NOTICE', () => {
    const files = tala({ license: 'MIT', files: ['dist'] });
    files['packages/layout-tala/LICENSE'] = 'Mozilla Public License Version 2.0\n';
    files['packages/layout-tala/NOTICE'] = 'Copyright 2022 Terrastruct Inc.\n';
    expect(checkLicenses(workspace(files))).toEqual([
      'packages/layout-tala/package.json: "license" must be "MPL-2.0 AND BSD-3-Clause AND MIT" (D818)',
      'packages/layout-tala/package.json: "files" must include LICENSE',
      'packages/layout-tala/package.json: "files" must include NOTICE',
      "packages/layout-tala/LICENSE: must be Mozilla's text of the MPL-2.0, unchanged",
      'packages/layout-tala/NOTICE: must contain "Mozilla Public License, v. 2.0"',
      'packages/layout-tala/NOTICE: must contain "Copyright 2009 The Go Authors."',
      'packages/layout-tala/NOTICE: must contain "Redistribution and use in source and binary forms, with or without"',
      'packages/layout-tala/NOTICE: must contain "Copyright (C) 2004 by Sun Microsystems, Inc. All rights reserved."',
      'packages/layout-tala/NOTICE: must contain "Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved."',
      'packages/layout-tala/NOTICE: must contain "Copyright 1984, 1987, 1989, 1992, 2000 by Stephen L. Moshier"',
      'packages/layout-tala/NOTICE: must contain "MIT License"',
      'packages/layout-tala/NOTICE: must contain "Permission is hereby granted, free of charge,"',
    ]);
  });
});
