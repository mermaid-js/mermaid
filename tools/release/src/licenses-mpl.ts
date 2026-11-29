/**
 * The one package that is not MIT (D797): `@mermaid-js/layout-tala`, a port of D2's TALA, is
 * MPL-2.0 where it is ported from TALA and D2, BSD-3-Clause where it is ported from Go's standard
 * library, and MIT for Mermaid's own code. MPL-2.0 is allowed there and nowhere else:
 * - a package outside `MPL_PACKAGES` whose `license` names MPL, or any file outside them whose
 *   header carries the MPL notice, fails;
 * - each package of `MPL_PACKAGES` (checked though it is private) has the `license` expression
 *   listed for it, a `LICENSE` with the MPL-2.0 text, a `NOTICE` with every copyright line and
 *   licence text its files are under, and both in its `"files"`. Its own spec
 *   (`licence-headers.spec.ts`) checks that every file names its licence.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

// cspell:ignore Terrastruct

interface MplPackage {
  readonly name: string;
  /** The SPDX expression of its `license` field. */
  readonly license: string;
  /** What its NOTICE must hold: each upstream's copyright line and licence text. */
  readonly notice: readonly string[];
}

/** The packages allowed MPL-2.0 code, by directory. Knut approved this one only (D797). */
const MPL_PACKAGES: Readonly<Record<string, MplPackage>> = {
  'packages/layout-tala': {
    name: '@mermaid-js/layout-tala',
    license: 'MPL-2.0 AND BSD-3-Clause AND MIT',
    notice: [
      'Copyright 2022 Terrastruct Inc.',
      'Mozilla Public License, v. 2.0',
      'Copyright 2009 The Go Authors.',
      'Redistribution and use in source and binary forms, with or without',
      'MIT License',
      'Permission is hereby granted, free of charge,',
    ],
  },
};

/** The MPL-2.0 notice of a file header (Exhibit A). */
const MPL_MARK = 'Mozilla Public License';
const MPL_TEXT = 'Mozilla Public License Version 2.0';
const SKIP = new Set(['node_modules', 'dist', 'generated']);

/** The comments a file starts with. */
function leading(source: string): string {
  const out: string[] = [];
  for (const line of source.split('\n')) {
    const t = line.trim();
    if (t === '' || t.startsWith('//') || t.startsWith('/*') || t.startsWith('*')) out.push(t);
    else break;
  }
  return out.join('\n');
}

function sources(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return SKIP.has(e.name) ? [] : sources(path);
    return /\.(?:ts|js|mjs)$/.test(e.name) ? [path] : [];
  });
}

const dirs = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !SKIP.has(e.name))
        .map((e) => join(dir, e.name))
    : [];

/** What an MPL package must have beside its files' headers. */
function checkMplPackage(root: string, pkg: string, want: MplPackage, problems: string[]): void {
  const dir = join(root, pkg);
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
    name?: string;
    license?: string;
    files?: string[];
  };
  if (manifest.name !== want.name) problems.push(`${pkg}/package.json: is not ${want.name}`);
  if (manifest.license !== want.license)
    problems.push(`${pkg}/package.json: "license" must be "${want.license}" (D797)`);
  for (const file of ['LICENSE', 'NOTICE'])
    if (!(manifest.files ?? []).includes(file))
      problems.push(`${pkg}/package.json: "files" must include ${file}`);
  const read = (file: string) =>
    existsSync(join(dir, file)) ? readFileSync(join(dir, file), 'utf8') : undefined;
  if (!read('LICENSE')?.includes(MPL_TEXT))
    problems.push(`${pkg}/LICENSE: must hold the MPL-2.0 text`);
  const notice = read('NOTICE');
  for (const text of want.notice)
    if (!notice?.includes(text)) problems.push(`${pkg}/NOTICE: must contain "${text}"`);
}

/** Problems with MPL-2.0 code under `root`: where it is, and what its package carries. */
export function checkMpl(root: string): string[] {
  const problems: string[] = [];
  const outside = 'is allowed only in @mermaid-js/layout-tala (D797)';
  for (const dir of [...dirs(join(root, 'packages')), ...dirs(join(root, 'tools'))]) {
    const pkg = relative(root, dir);
    const want = MPL_PACKAGES[pkg];
    if (want !== undefined) {
      checkMplPackage(root, pkg, want, problems);
      continue;
    }
    const manifestPath = join(dir, 'package.json');
    if (existsSync(manifestPath)) {
      const license = (JSON.parse(readFileSync(manifestPath, 'utf8')) as { license?: unknown })
        .license;
      if (typeof license === 'string' && /\bMPL\b/.test(license))
        problems.push(`${pkg}/package.json: MPL-2.0 ${outside}`);
    }
    for (const file of sources(dir))
      if (leading(readFileSync(file, 'utf8')).includes(MPL_MARK))
        problems.push(`${relative(root, file)}: MPL-2.0 code ${outside}`);
  }
  return problems;
}
