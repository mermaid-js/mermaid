import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkLicenses } from './licenses.ts';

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
const MPL_FILE = `${EXHIBIT_A}// Ported from TALA (d2 d2layouts/d2talalayout/layout.go), Copyright 2022 Terrastruct Inc.\nexport {};\n`;

const NOTICE = [
  'Copyright 2022 Terrastruct Inc.',
  'subject to the terms of the Mozilla Public License, v. 2.0.',
  'Copyright 2009 The Go Authors.',
  'Redistribution and use in source and binary forms, with or without',
  'The MIT License (MIT)',
  'Permission is hereby granted, free of charge, to any person',
].join('\n');

/** `@mermaid-js/layout-tala` as D797 has it: private, MPL code, LICENSE and NOTICE shipped. */
const tala = (manifest: object = {}): Record<string, string> => ({
  'packages/layout-tala/package.json': JSON.stringify({
    name: '@mermaid-js/layout-tala',
    private: true,
    license: 'MPL-2.0 AND BSD-3-Clause AND MIT',
    files: ['dist', 'LICENSE', 'NOTICE'],
    ...manifest,
  }),
  'packages/layout-tala/LICENSE': 'Mozilla Public License Version 2.0\n',
  'packages/layout-tala/NOTICE': NOTICE,
  'packages/layout-tala/src/layout.ts': MPL_FILE,
});

describe('MPL-2.0 in @mermaid-js/layout-tala only (D797)', () => {
  it('passes for layout-tala with its licence, LICENSE and NOTICE', () => {
    expect(checkLicenses(workspace(tala()))).toEqual([]);
  });

  it('fails MPL-2.0 code in another package, published or private, and in a tool', () => {
    const root = workspace({
      ...tala(),
      'packages/layout-elk/package.json': JSON.stringify({ name: '@mermaid-js/layout-elk' }),
      'packages/layout-elk/src/a.ts': MPL_FILE,
      'packages/bench/package.json': JSON.stringify({ name: 'bench', private: true }),
      'packages/bench/src/b.spec.ts': MPL_FILE,
      'tools/x/c.ts': MPL_FILE,
    });
    expect(checkLicenses(root).sort()).toEqual([
      'packages/bench/src/b.spec.ts: MPL-2.0 code is allowed only in @mermaid-js/layout-tala (D797)',
      'packages/layout-elk/src/a.ts: MPL-2.0 code is allowed only in @mermaid-js/layout-tala (D797)',
      'tools/x/c.ts: MPL-2.0 code is allowed only in @mermaid-js/layout-tala (D797)',
    ]);
  });

  it('fails another package whose licence names MPL-2.0', () => {
    const root = workspace({
      ...tala(),
      'packages/core/package.json': JSON.stringify({
        name: '@mermaid-js/core',
        license: 'MPL-2.0',
      }),
    });
    expect(checkLicenses(root)).toEqual([
      'packages/core/package.json: MPL-2.0 is allowed only in @mermaid-js/layout-tala (D797)',
    ]);
  });

  it('fails layout-tala without its licence expression, LICENSE or NOTICE', () => {
    const files = tala({ license: 'MIT', files: ['dist'] });
    delete files['packages/layout-tala/LICENSE'];
    files['packages/layout-tala/NOTICE'] = 'Copyright 2022 Terrastruct Inc.\n';
    expect(checkLicenses(workspace(files))).toEqual([
      'packages/layout-tala/package.json: "license" must be "MPL-2.0 AND BSD-3-Clause AND MIT" (D797)',
      'packages/layout-tala/package.json: "files" must include LICENSE',
      'packages/layout-tala/package.json: "files" must include NOTICE',
      'packages/layout-tala/LICENSE: must hold the MPL-2.0 text',
      'packages/layout-tala/NOTICE: must contain "Mozilla Public License, v. 2.0"',
      'packages/layout-tala/NOTICE: must contain "Copyright 2009 The Go Authors."',
      'packages/layout-tala/NOTICE: must contain "Redistribution and use in source and binary forms, with or without"',
      'packages/layout-tala/NOTICE: must contain "MIT License"',
      'packages/layout-tala/NOTICE: must contain "Permission is hereby granted, free of charge,"',
    ]);
  });
});
