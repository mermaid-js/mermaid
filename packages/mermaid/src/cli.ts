#!/usr/bin/env node
/// <reference types="node" />
/**
 * The `mermaid` bin (D85, R-ASCII-4): `mermaid render [file|-] --format ascii|svg`, and
 * `mermaid font-table <font>`, which makes a `fontTables` entry from a font file (D895).
 *
 * Zero-dependency (R-PERF-2): node builtins and this package only; `pnpm check:deps` checks the
 * bin's imports. This file only gives `run` (`cli-run.ts`, the commands) Node: argv, the streams,
 * files, `parseArgs` and Brotli, and sets the exit code it returns.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { brotliDecompressSync } from 'node:zlib';
import {
  FONT_TABLE_OPTIONS,
  RENDER_OPTIONS,
  run,
  type CliIo,
  type FontTableArgs,
  type RenderArgs,
} from './cli-run.ts';

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

const renderArgs = (args: string[]): RenderArgs =>
  parseArgs({ args, allowPositionals: true, options: RENDER_OPTIONS });

const fontTableArgs = (args: string[]): FontTableArgs =>
  parseArgs({ args, allowPositionals: true, options: FONT_TABLE_OPTIONS });

const io: CliIo = {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  readStdin,
  readText: (file) => readFile(file, 'utf8'),
  readBytes: (file) => readFile(file),
  writeText: (file, text) => writeFile(file, text),
  isTTY: process.stdout.isTTY,
  noColor: process.env.NO_COLOR,
  columns: () => process.stdout.columns || Number(process.env.COLUMNS),
  cwd: process.cwd(),
  // Bounded: a WOFF2 file cannot make Brotli write more than its table directory declares.
  brotli: (data, maxLength) => brotliDecompressSync(data, { maxOutputLength: maxLength }),
  parse: { render: renderArgs, fontTable: fontTableArgs },
};

process.exitCode = await run(process.argv.slice(2), io);
