/**
 * Where MPL-2.0 code may be (D818). `@mermaid-js/layout-tala`, a port of D2's TALA, is MPL-2.0
 * where it is ported from TALA and D2, BSD-3-Clause where it is ported from Go's standard
 * library, and MIT for Mermaid's own code. The conformance suite's TALA folder, which is private
 * and never published, holds test-only ports and copies of TALA's test data, and the Go oracle
 * that writes the goldens holds code taken from TALA and inputs made from its test data. Those
 * three places may hold MPL-2.0 code and nothing else in the repository may:
 * - a source file anywhere else (any kind, in `dist` and dot folders too) whose comments carry
 *   an MPL notice anywhere in the file (Exhibit A, however it is wrapped, the licence's URL or
 *   an SPDX id) fails; so does a `package.json` anywhere whose `license` or legacy `licenses`
 *   names the MPL in any form;
 * - the package (checked though it is private) has the `license` expression listed for it,
 *   Mozilla's text of the licence as its `LICENSE`, a `NOTICE` with every copyright line and
 *   licence text its files are under, and both in its `"files"`. Its own spec, and the
 *   conformance folder's for that folder and the oracle, check that every file names its
 *   licence.
 * The places are paths as the walk finds them: a symlink or a sibling directory is not one.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { licensePath } from './license-path.ts';

// cspell:ignore Terrastruct Moshier

interface MplPackage {
  readonly name: string;
  /** The SPDX expression of its `license` field. */
  readonly license: string;
  /** What its NOTICE must hold: each upstream's copyright line and licence text. */
  readonly notice: readonly string[];
}

/** The package allowed MPL-2.0 code. Knut approved it on 2026-11-29 (D818). */
const MPL_PACKAGE: Readonly<Record<string, MplPackage>> = {
  'packages/layout-tala': {
    name: '@mermaid-js/layout-tala',
    license: 'MPL-2.0 AND BSD-3-Clause AND MIT',
    notice: [
      'Copyright 2022 Terrastruct Inc.',
      'Mozilla Public License, v. 2.0',
      'Copyright 2009 The Go Authors.',
      'Redistribution and use in source and binary forms, with or without',
      'Copyright (C) 2004 by Sun Microsystems, Inc. All rights reserved.',
      'Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.',
      'Copyright 1984, 1987, 1989, 1992, 2000 by Stephen L. Moshier',
      'MIT License',
      'Permission is hereby granted, free of charge,',
    ],
  },
};

/** The test-only folders allowed MPL-2.0 code, never published (Knut, 2026-11-29, D818). */
const MPL_TEST_FOLDERS = ['packages/conformance/src/tala', 'tools/tala-oracle'];

/** The SHA-256 of Mozilla's text of the MPL-2.0 (https://www.mozilla.org/media/MPL/2.0/index.txt). */
const MPL_TEXT_SHA256 = '3f3d9e0024b1921b067d6f7f88deb4a60cbe7a78e76c64e3f1d7fc3b779b9d04';

/** Source files of every kind the repository has, Go kept as `.go.txt` included. */
const SOURCE = /\.(?:[cm]?[jt]sx?|go|go\.txt|py|sh)$/;

/** Not walked: dependencies, git's own folder, and another checkout (a git worktree). */
const skip = (dir: string, name: string, root: string) =>
  name === 'node_modules' ||
  name === '.git' ||
  (dir !== root && existsSync(join(dir, name, '.git')));

/** An MPL notice in comment text: Exhibit A however it is wrapped, or the licence's URL. */
const MPL_NOTICE = /Mozilla Public License|mozilla\.org\/MPL/i;
/** An SPDX id that names the MPL, on its own comment line. */
const MPL_SPDX = /SPDX-License-Identifier:.*\bMPL/i;

/** Every comment line of a file, wherever it is, without comment marks. */
function commentLines(source: string): string[] {
  const out: string[] = [];
  let inBlock = false;
  for (const line of source.split('\n')) {
    const t = line.trim();
    if (inBlock) {
      out.push(t);
      if (t.includes('*/')) inBlock = false;
    } else if (t.startsWith('//') || t.startsWith('#')) out.push(t);
    else if (t.startsWith('/*')) {
      out.push(t);
      inBlock = !t.includes('*/', 2);
    }
  }
  return out.map((l) => l.replace(/\/\*+|\*+\/|^\*|\/\/+|^#!?/g, ' ').trim());
}

/** Whether a source file's comments carry an MPL notice, anywhere in the file. */
function carriesMpl(source: string): boolean {
  const lines = commentLines(source);
  return (
    lines.some((l) => MPL_SPDX.test(l)) || MPL_NOTICE.test(lines.join(' ').replace(/\s+/g, ' '))
  );
}

/** Whether a `license` field names the MPL, as a string, an object or a list of either. */
function namesMpl(license: unknown): boolean {
  if (typeof license === 'string') return /\bMPL|Mozilla/i.test(license);
  if (Array.isArray(license)) return license.some(namesMpl);
  if (license !== null && typeof license === 'object') return Object.values(license).some(namesMpl);
  return false;
}

/** Every file under `dir`, as walked: a symlinked folder is followed under its own path, unless it loops. */
function walk(root: string, dir: string, above: ReadonlySet<string>): string[] {
  const real = realpathSync(dir);
  if (above.has(real)) return [];
  const seen = new Set([...above, real]);
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (skip(dir, e.name, root)) return [];
    const path = join(dir, e.name);
    const isDir = e.isDirectory() || (e.isSymbolicLink() && statSync(path).isDirectory());
    return isDir ? walk(root, path, seen) : [licensePath(root, path)];
  });
}

/** What the package must have beside its files' headers. */
function checkMplPackage(root: string, pkg: string, want: MplPackage, problems: string[]): void {
  const dir = join(root, pkg);
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
    name?: string;
    license?: string;
    files?: string[];
  };
  if (manifest.name !== want.name) problems.push(`${pkg}/package.json: is not ${want.name}`);
  if (manifest.license !== want.license)
    problems.push(`${pkg}/package.json: "license" must be "${want.license}" (D818)`);
  for (const file of ['LICENSE', 'NOTICE'])
    if (!(manifest.files ?? []).includes(file))
      problems.push(`${pkg}/package.json: "files" must include ${file}`);
  const read = (file: string) =>
    existsSync(join(dir, file)) ? readFileSync(join(dir, file), 'utf8') : undefined;
  const license = read('LICENSE');
  if (
    license === undefined ||
    createHash('sha256').update(license).digest('hex') !== MPL_TEXT_SHA256
  )
    problems.push(`${pkg}/LICENSE: must be Mozilla's text of the MPL-2.0, unchanged`);
  const notice = read('NOTICE');
  for (const text of want.notice)
    if (!notice?.includes(text)) problems.push(`${pkg}/NOTICE: must contain "${text}"`);
}

const inside = (path: string, place: string) => path === place || path.startsWith(`${place}/`);

/** Problems with MPL-2.0 code under `root`: where it is, and what its package carries. */
export function checkMpl(root: string): string[] {
  const problems: string[] = [];
  const places = [...Object.keys(MPL_PACKAGE), ...MPL_TEST_FOLDERS];
  const outside = `is allowed only in ${places.join(', ')} (D818)`;
  for (const [pkg, want] of Object.entries(MPL_PACKAGE)) {
    if (existsSync(join(root, pkg, 'package.json'))) checkMplPackage(root, pkg, want, problems);
    else if (existsSync(join(root, pkg))) problems.push(`${pkg}: has no package.json (D818)`);
  }
  for (const file of walk(root, root, new Set()).sort()) {
    if (places.some((p) => inside(file, p))) continue;
    const name = file.split('/').pop()!;
    if (name === 'package.json') {
      const manifest = JSON.parse(readFileSync(join(root, file), 'utf8')) as {
        license?: unknown;
        licenses?: unknown;
      };
      if (namesMpl(manifest.license) || namesMpl(manifest.licenses))
        problems.push(`${file}: MPL-2.0 ${outside}`);
    } else if (SOURCE.test(name) && carriesMpl(readFileSync(join(root, file), 'utf8')))
      problems.push(`${file}: MPL-2.0 code ${outside}`);
  }
  return problems;
}
