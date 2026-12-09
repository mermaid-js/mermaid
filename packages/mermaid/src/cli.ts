#!/usr/bin/env node
/// <reference types="node" />
// cspell:words wght
/**
 * The `mermaid` bin (D85, R-ASCII-4): `mermaid render [file|-] --format ascii|svg`, and
 * `mermaid font-table <font>`, which makes a `fontTables` entry from a font file (D895).
 *
 * Zero-dependency (R-PERF-2): node builtins and this package only; `pnpm check:deps` checks the
 * bin's imports. Measures with the table measurer (`deterministic`, R-TEXT-7), so the output
 * is byte-identical everywhere. The diagram goes to stdout; diagnostics (R-ERR-2 snippet and
 * caret, already in `MermaidError.message`) go to stderr, warnings only with `--warnings`.
 * Exit 0 on success, 1 on an error (usage errors included), 2 on the API's UNSUPPORTED_FORMAT.
 * `--charset` and `--width` are explicit text options (`TextRenderOptions.ascii`): they win
 * over the diagram's own `ascii` config.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { brotliDecompressSync } from 'node:zlib';
import { autoloadPlugins, registerPlugin } from './cli-plugins.ts';
import {
  createMermaid,
  MermaidError,
  type InitializeConfig,
  type Mermaid,
  type RenderResult,
  type TextRenderOptions,
  type TextRenderResult,
} from './index.ts';
import { VERSION } from './version.ts';

const USAGE = `Usage: mermaid render [file|-] --format ascii|svg [options]
       mermaid font-table <font> [options]

Renders a Mermaid diagram from a file, or from stdin when the file is - or left out,
and writes it to stdout.

Options:
  --format ascii|svg       Output format (required). ascii is text in character cells.
  --charset unicode|ascii  Text glyph set: unicode box drawing (default) or pure ascii.
  --width N|auto           Fit text output into N columns; auto uses the terminal's width.
  --plugin <package>       Register a Mermaid plugin package (repeatable). The package is
                           looked up from the current directory: its default export (or its
                           only plugin export) is a lazy diagram, a diagram plugin or an
                           extension.
  --autoload               Register every plugin your package.json lists, as
                           @mermaid-js/plugin-autoload does (install it with your plugins;
                           the command fails and names it when it is missing).
  --warnings               Write warnings to stderr, plugins skipped by --autoload included.
  -h, --help               Show this help.
  -v, --version            Show the version.

--charset and --width win over ascii.charset and ascii.maxWidth set in the diagram
(front matter or directives); without them the diagram's own settings apply.

With one or two plugins name them with --plugin;
with many, list them in package.json and use --autoload (--plugin ones register after).

Errors go to stderr. Exit status: 0 on success, 1 on an error (a bad option or
--format value included), 2 when the diagram type cannot be rendered in the
requested format.

mermaid font-table <font> [options]

Makes a fontTables entry (JSON) from a TTF, OTF or WOFF2 font file, so that text in
that font is measured in Node and under deterministic: true. Writes it to stdout.

Options:
  --bold <file>            The bold font. Without it, bold text uses the regular
                           advances, unless --weight names a bold weight.
  --family <name>          The family the table measures; default: the font's name.
  --alias <name>           Another family name measured with the table (repeatable).
  --weight <r>[,<b>]       For a variable font: the wght of the regular column and of
                           the bold one, e.g. 400,700. Other axes stay at their defaults.
  --ranges <list>          Add blocks, comma-separated: latin-ext, greek, cyrillic.
                           The table is then format 2.
  -o, --output <file>      Write the table to a file instead of stdout.

Warnings (an ignored --weight, characters the font lacks) go to stderr.
`;

const CONFIG: InitializeConfig = { deterministic: true };
const EXIT_ERROR = 1;
const EXIT_UNSUPPORTED = 2;

class UsageError extends Error {}

interface Command {
  file: string | undefined;
  format: 'ascii' | 'svg';
  /** `--charset` and `--width`: explicit, so they win over the diagram's own `ascii` config. */
  ascii: NonNullable<TextRenderOptions['ascii']>;
  warnings: boolean;
  /** `--plugin`, in order. */
  plugins: string[];
  autoload: boolean;
}

function terminalColumns(): number | undefined {
  const columns = process.stdout.columns || Number(process.env.COLUMNS);
  return Number.isInteger(columns) && columns > 0 ? columns : undefined;
}

function maxWidth(width: string | undefined): number | undefined {
  if (width === undefined) return undefined;
  // Not a TTY and no COLUMNS: no limit.
  if (width === 'auto') return terminalColumns();
  if (!/^\d+$/.test(width) || Number(width) < 1) {
    throw new UsageError(`--width must be a positive number or auto, got "${width}"`);
  }
  return Number(width);
}

type Charset = 'ascii' | 'unicode';

function glyphs(charset: string | undefined): Charset | undefined {
  if (charset === undefined || charset === 'ascii' || charset === 'unicode') return charset;
  throw new UsageError(`--charset must be ascii or unicode, got "${charset}"`);
}

function parse(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        format: { type: 'string' },
        charset: { type: 'string' },
        width: { type: 'string' },
        warnings: { type: 'boolean', default: false },
        plugin: { type: 'string', multiple: true, default: [] },
        autoload: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
    });
  } catch (e) {
    throw new UsageError((e as Error).message, { cause: e });
  }
}

function command(argv: string[]): Command | 'help' | 'version' {
  const { values, positionals } = parse(argv);
  if (values.help) return 'help';
  if (values.version) return 'version';
  const [name, file, ...rest] = positionals;
  if (name !== 'render') {
    throw new UsageError(name === undefined ? 'missing command' : `unknown command "${name}"`);
  }
  if (rest.length > 0) throw new UsageError('render takes one file');
  if (values.format === undefined) throw new UsageError('--format ascii|svg is required');
  if (values.format !== 'ascii' && values.format !== 'svg')
    throw new UsageError(`--format must be ascii or svg, got "${values.format}"`);
  const charset = glyphs(values.charset);
  const width = maxWidth(values.width);
  const ascii: Command['ascii'] = {
    ...(charset === undefined ? {} : { charset }),
    ...(width === undefined ? {} : { maxWidth: width }),
  };
  return {
    file: file === '-' ? undefined : file,
    format: values.format,
    ascii,
    warnings: values.warnings,
    plugins: values.plugin,
    autoload: values.autoload,
  };
}

interface FontTableCommand {
  regular: string;
  bold: string | undefined;
  family: string | undefined;
  aliases: string[];
  weights: number[] | undefined;
  ranges: string[] | undefined;
  output: string | undefined;
}

function fontTableArgs(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        bold: { type: 'string' },
        family: { type: 'string' },
        alias: { type: 'string', multiple: true, default: [] },
        weight: { type: 'string' },
        ranges: { type: 'string' },
        output: { type: 'string', short: 'o' },
      },
    });
  } catch (e) {
    throw new UsageError((e as Error).message, { cause: e });
  }
}

function weights(value: string | undefined): number[] | undefined {
  if (value === undefined) return undefined;
  const list = value.split(',').map((w) => w.trim());
  if (list.length > 2 || !list.every((w) => /^\d+(\.\d+)?$/.test(w) && Number(w) > 0))
    throw new UsageError(`--weight must be one or two weights, e.g. 400,700, got "${value}"`);
  return list.map(Number);
}

function fontTableCommand(argv: string[]): FontTableCommand {
  const { values, positionals } = fontTableArgs(argv);
  const [regular, ...rest] = positionals;
  if (regular === undefined) throw new UsageError('font-table needs a font file');
  if (rest.length > 0) throw new UsageError('font-table takes one font file; use --bold for bold');
  return {
    regular,
    bold: values.bold,
    family: values.family,
    aliases: values.alias,
    weights: weights(values.weight),
    ranges: values.ranges?.split(',').map((r) => r.trim()),
    output: values.output,
  };
}

async function fontFile(file: string): Promise<{ name: string; bytes: Uint8Array }> {
  try {
    return { name: file, bytes: await readFile(file) };
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code ?? String(e);
    throw new UsageError(`cannot read ${file} (${code})`, { cause: e });
  }
}

/** `mermaid font-table`: the generator and core's check load only for this command (D895). */
async function fontTable(argv: string[]): Promise<number> {
  const cmd = fontTableCommand(argv);
  const { fontTable: make, FontError, RANGES } = await import('./font-table/generate.ts');
  const unknown = cmd.ranges?.find((r) => !Object.hasOwn(RANGES, r));
  if (unknown !== undefined)
    throw new UsageError(`--ranges takes ${Object.keys(RANGES).join(', ')}, got "${unknown}"`);
  const files = {
    regular: await fontFile(cmd.regular),
    ...(cmd.bold === undefined ? {} : { bold: await fontFile(cmd.bold) }),
  };
  let result: ReturnType<typeof make>;
  try {
    result = make(files, cmd, brotliDecompressSync);
  } catch (e) {
    if (e instanceof FontError) throw new UsageError(e.message, { cause: e });
    throw e;
  }
  // The same check as initialize({ fontTables }): a family name that is not one, say.
  const { createTableMeasurer } = await import('@mermaid-js/core/text/font-tables');
  try {
    createTableMeasurer({ faces: [result.table] });
  } catch (e) {
    throw new UsageError((e as Error).message, { cause: e });
  }
  for (const w of result.warnings) write(process.stderr, `mermaid: warning: ${w}`);
  // A list of names on one line, as Prettier writes it.
  const oneLine = (_: string, names: string): string => `[${names.split(/,\s+/).join(', ')}]`;
  const json = `${JSON.stringify(result.table, null, 2).replace(/\[\s+("[^\]]*")\s+\]/g, oneLine)}\n`;
  if (cmd.output === undefined) process.stdout.write(json);
  else await writeFile(cmd.output, json);
  return 0;
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function source(file: string | undefined): Promise<string> {
  if (file === undefined) return readStdin();
  try {
    return await readFile(file, 'utf8');
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code ?? String(e);
    throw new Error(`cannot read ${file} (${code})`, { cause: e });
  }
}

/**
 * A `mermaid` with the plugins the command asks for (D589), resolved from the working
 * directory: `--autoload` first, then each `--plugin` in order. Returns the autoload warnings.
 */
async function withPlugins(
  cmd: Command
): Promise<{ mermaid: Mermaid; warnings: readonly { code: string; message: string }[] }> {
  const mermaid = createMermaid();
  const cwd = process.cwd();
  const warnings = cmd.autoload ? await autoloadPlugins(mermaid, cwd) : [];
  for (const name of cmd.plugins) await registerPlugin(mermaid, name, cwd);
  return { mermaid, warnings };
}

async function render(
  mermaid: Mermaid,
  cmd: Command,
  text: string
): Promise<RenderResult | TextRenderResult> {
  const options = {
    format: cmd.format,
    config: CONFIG,
    ascii: cmd.ascii,
  } as unknown as TextRenderOptions;
  await mermaid.prepare(text, options);
  return mermaid.renderSync(text, options);
}

function write(stream: NodeJS.WriteStream, text: string): void {
  stream.write(text.endsWith('\n') ? text : `${text}\n`);
}

async function main(argv: string[]): Promise<number> {
  let cmd: Command | 'help' | 'version';
  let text: string;
  let plugins: Awaited<ReturnType<typeof withPlugins>>;
  try {
    if (argv[0] === 'font-table' && !argv.some((a) => a === '-h' || a === '--help'))
      return await fontTable(argv.slice(1));
    cmd = command(argv);
    if (cmd === 'help') {
      process.stdout.write(USAGE);
      return 0;
    }
    if (cmd === 'version') {
      write(process.stdout, VERSION);
      return 0;
    }
    text = await source(cmd.file);
    plugins = await withPlugins(cmd);
  } catch (e) {
    const hint = e instanceof UsageError ? "\nRun 'mermaid --help' for usage." : '';
    write(process.stderr, `mermaid: ${(e as Error).message}${hint}`);
    return EXIT_ERROR;
  }
  const name = cmd.file ?? '<stdin>';
  // Before the render: a plugin that was skipped is the likely reason a render then fails.
  if (cmd.warnings) {
    for (const w of plugins.warnings)
      write(process.stderr, `mermaid: warning ${w.code}: ${w.message}`);
  }
  try {
    const result = await render(plugins.mermaid, cmd, text);
    write(process.stdout, 'format' in result ? result.text : result.svg);
    if (cmd.warnings) {
      for (const w of result.warnings)
        write(process.stderr, `${name}: warning ${w.code}: ${w.message}`);
    }
    return 0;
  } catch (e) {
    write(process.stderr, `${name}: ${e instanceof Error ? e.message : String(e)}`);
    return e instanceof MermaidError && e.code === 'UNSUPPORTED_FORMAT'
      ? EXIT_UNSUPPORTED
      : EXIT_ERROR;
  }
}

process.exitCode = await main(process.argv.slice(2));
