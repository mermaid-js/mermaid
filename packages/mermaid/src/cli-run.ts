/// <reference types="node" />
// cspell:words sfnt wght
/**
 * The `mermaid` bin's logic (D85, R-ASCII-4, D895): `run(argv, io)` parses the arguments, runs
 * `render` or `font-table`, writes through `io` and returns the exit code. `cli.ts` gives it Node's
 * streams, files, `parseArgs` and Brotli; specs give it their own, so the CLI is tested in the
 * same process as well as through the real bin.
 *
 * Zero-dependency (R-PERF-2): this package only. Measures with the table measurer
 * (`deterministic`, R-TEXT-7), so the output is byte-identical everywhere. The diagram goes to
 * stdout; diagnostics (R-ERR-2 snippet and caret, already in `MermaidError.message`) go to stderr,
 * warnings only with `--warnings`. Exit 0 on success, 1 on an error (usage errors included), 2 on
 * the API's UNSUPPORTED_FORMAT. `--charset` and `--width` are explicit text options
 * (`TextRenderOptions.ascii`): they win over the diagram's own `ascii` config.
 */
import { ansiRows, printable } from './cli-color.ts';
import { autoloadPlugins, registerPlugin } from './cli-plugins.ts';
import type { Brotli } from './font-table/sfnt.ts';
import {
  createMermaid,
  MermaidError,
  type InitializeConfig,
  type Mermaid,
  type RenderResult,
  type StyledTextRenderResult,
  type TextRenderOptions,
  type TextRenderResult,
} from './index.ts';
import { VERSION } from './version.ts';

/** `render`'s options, for `parseArgs`. */
export const RENDER_OPTIONS = {
  format: { type: 'string' },
  charset: { type: 'string' },
  color: { type: 'string' },
  width: { type: 'string' },
  warnings: { type: 'boolean', default: false },
  plugin: { type: 'string', multiple: true, default: [] as string[] },
  autoload: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
  version: { type: 'boolean', short: 'v', default: false },
} as const;

/** `font-table`'s options, for `parseArgs`. */
export const FONT_TABLE_OPTIONS = {
  bold: { type: 'string' },
  family: { type: 'string' },
  alias: { type: 'string', multiple: true, default: [] as string[] },
  weight: { type: 'string' },
  ranges: { type: 'string' },
  output: { type: 'string', short: 'o' },
  help: { type: 'boolean', short: 'h', default: false },
} as const;

/** `render`'s arguments, as `parseArgs` gives them. */
export interface RenderArgs {
  values: {
    format?: string;
    charset?: string;
    color?: string;
    width?: string;
    warnings: boolean;
    plugin: string[];
    autoload: boolean;
    help: boolean;
    version: boolean;
  };
  positionals: string[];
}

/** `font-table`'s arguments, as `parseArgs` gives them. */
export interface FontTableArgs {
  values: {
    bold?: string;
    family?: string;
    alias: string[];
    weight?: string;
    ranges?: string;
    output?: string;
    help: boolean;
  };
  positionals: string[];
}

/** What the bin gives `run`: Node's streams, files, argument parser and Brotli. */
export interface CliIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  readonly readStdin: () => Promise<string>;
  readonly readText: (file: string) => Promise<string>;
  readonly readBytes: (file: string) => Promise<Uint8Array>;
  readonly writeText: (file: string, text: string) => Promise<void>;
  /** The terminal's width in columns, from the stream or `COLUMNS`, if known. */
  readonly isTTY?: boolean;
  readonly noColor?: string;
  readonly columns: () => number | undefined;
  /** Where plugins are looked up from. */
  readonly cwd: string;
  readonly brotli: Brotli;
  /** `parseArgs` for each command; each throws on an unknown or malformed option. */
  readonly parse: {
    readonly render: (argv: string[]) => RenderArgs;
    readonly fontTable: (argv: string[]) => FontTableArgs;
  };
}

const FONT_TABLE_USAGE = `mermaid font-table <font> [options]

Makes a fontTables entry (JSON) from a TTF, OTF or WOFF2 font file, so that text in
that font is measured in Node and under deterministic: true. Writes it to stdout.

Options:
  --bold <file>            The bold font. Without it, bold text uses the regular
                           advances, unless --weight names a bold weight.
  --family <name>          The family the table measures; default: the font's name.
  --alias <name>           Another family name measured with the table (repeatable).
  --weight <r>[,<b>]       For a variable font: the wght of the regular column and of
                           the bold one, e.g. 400,700. Other axes stay at their defaults;
                           a weight outside the wght axis is clamped to it.
  --ranges <list>          Add blocks, comma-separated: latin-ext, greek, cyrillic.
                           The table is then format 2.
  -o, --output <file>      Write the table to a file instead of stdout.
  -h, --help               Show this help.

A table holds advances up to 1295 thousandths of an em; a wider glyph is capped there.
A character the font lacks is measured as the mean a-z advance; for a font without
a-z, as the mean of the characters it has; for a font with none of those, half an em.

Warnings (an ignored or clamped --weight, characters the font lacks, capped advances)
go to stderr.
`;

const USAGE = `Usage: mermaid render [file|-] --format ascii|svg [options]
       mermaid font-table <font> [options]

Renders a Mermaid diagram from a file, or from stdin when the file is - or left out,
and writes it to stdout.

Options:
  --format ascii|svg       Output format (required). ascii is text in character cells.
  --charset unicode|ascii  Text glyph set: unicode box drawing (default) or pure ascii.
  --color never|auto|always Terminal color for text. Defaults to never. Auto respects NO_COLOR and pipes.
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

${FONT_TABLE_USAGE}`;

const CONFIG: InitializeConfig = { deterministic: true };
const EXIT_ERROR = 1;
const EXIT_UNSUPPORTED = 2;

class UsageError extends Error {}

interface Command {
  file: string | undefined;
  format: 'ascii' | 'svg';
  styled: boolean;
  /** `--charset` and `--width`: explicit, so they win over the diagram's own `ascii` config. */
  ascii: NonNullable<TextRenderOptions['ascii']>;
  warnings: boolean;
  /** `--plugin`, in order. */
  plugins: string[];
  autoload: boolean;
}

function maxWidth(width: string | undefined, io: CliIo): number | undefined {
  if (width === undefined) return undefined;
  if (width === 'auto') {
    // Not a TTY and no COLUMNS: no limit.
    const columns = io.columns();
    return columns !== undefined && Number.isInteger(columns) && columns > 0 ? columns : undefined;
  }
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

/** `parse`'s result, or a `UsageError` with its message. */
function parsed<T>(parse: (argv: string[]) => T, argv: string[]): T {
  try {
    return parse(argv);
  } catch (e) {
    throw new UsageError((e as Error).message, { cause: e });
  }
}

function outputFormat(value: string | undefined): Command['format'] {
  if (value === undefined) throw new UsageError('--format ascii|svg is required');
  if (value !== 'ascii' && value !== 'svg')
    throw new UsageError(`--format must be ascii or svg, got "${value}"`);
  return value;
}

function useColor(value: string | undefined, io: CliIo): boolean {
  if (value === undefined || value === 'never') return false;
  if (value === 'always') return true;
  if (value === 'auto') return Boolean(io.isTTY && !io.noColor);
  throw new UsageError(`--color must be never, auto or always, got "${value}"`);
}

function command(argv: string[], io: CliIo): Command | 'help' | 'version' {
  const { values, positionals } = parsed(io.parse.render, argv);
  if (values.help) return 'help';
  if (values.version) return 'version';
  const [name, file, ...rest] = positionals;
  if (name !== 'render') {
    throw new UsageError(name === undefined ? 'missing command' : `unknown command "${name}"`);
  }
  if (rest.length > 0) throw new UsageError('render takes one file');
  const format = outputFormat(values.format);
  const charset = glyphs(values.charset);
  const width = maxWidth(values.width, io);
  return {
    file: file === '-' ? undefined : file,
    format,
    styled: useColor(values.color, io),
    ascii: {
      ...(charset === undefined ? {} : { charset }),
      ...(width === undefined ? {} : { maxWidth: width }),
    },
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

function weights(value: string | undefined): number[] | undefined {
  if (value === undefined) return undefined;
  const list = value.split(',').map((w) => w.trim());
  if (list.length > 2 || !list.every((w) => /^\d+(\.\d+)?$/.test(w) && Number(w) > 0))
    throw new UsageError(`--weight must be one or two weights, e.g. 400,700, got "${value}"`);
  return list.map(Number);
}

function fontTableCommand(argv: string[], io: CliIo): FontTableCommand | 'help' {
  const { values, positionals } = parsed(io.parse.fontTable, argv);
  if (values.help) return 'help';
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

/**
 * `step()`, which reads or writes `file`, or an error that names the file and the system's
 * code: a `UsageError` if `usage`.
 */
async function fileStep<T>(
  verb: 'read' | 'write',
  file: string,
  step: () => Promise<T>,
  usage: boolean
): Promise<T> {
  try {
    return await step();
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code ?? String(e);
    const message = `cannot ${verb} ${file} (${code})`;
    throw usage ? new UsageError(message, { cause: e }) : new Error(message, { cause: e });
  }
}

/** Runs `step`, turning an error that `is` into a `UsageError` with its message. */
function asUsage<T>(step: () => T, is: (e: unknown) => boolean): T {
  try {
    return step();
  } catch (e) {
    if (is(e)) throw new UsageError((e as Error).message, { cause: e });
    throw e;
  }
}

/** `value` as JSON, with a list of names on one line, as Prettier writes it. */
function json(value: unknown): string {
  const oneLine = (_: string, names: string): string => `[${names.split(/,\s+/).join(', ')}]`;
  return `${JSON.stringify(value, null, 2).replace(/\[\s+("[^\]]*")\s+\]/g, oneLine)}\n`;
}

/** `mermaid font-table`: the generator and core's check load only for this command (D895). */
async function fontTable(argv: string[], io: CliIo): Promise<number> {
  const cmd = fontTableCommand(argv, io);
  if (cmd === 'help') {
    io.stdout(FONT_TABLE_USAGE);
    return 0;
  }
  const { fontTable: make, FontError, RANGES } = await import('./font-table/generate.ts');
  const unknown = cmd.ranges?.find((r) => !Object.hasOwn(RANGES, r));
  if (unknown !== undefined)
    throw new UsageError(`--ranges takes ${Object.keys(RANGES).join(', ')}, got "${unknown}"`);
  const read = async (file: string) => ({
    name: file,
    bytes: await fileStep('read', file, () => io.readBytes(file), true),
  });
  const files = {
    regular: await read(cmd.regular),
    ...(cmd.bold === undefined ? {} : { bold: await read(cmd.bold) }),
  };
  const result = asUsage(
    () => make(files, cmd, io.brotli),
    (e) => e instanceof FontError
  );
  // The same check as initialize({ fontTables }): a family name that is not one, say.
  const { createTableMeasurer } = await import('@mermaid-js/core/text/font-tables');
  asUsage(
    () => createTableMeasurer({ faces: [result.table] }),
    (e) => e instanceof MermaidError
  );
  for (const w of result.warnings) line(io.stderr, `mermaid: warning: ${w}`);
  if (cmd.output === undefined) io.stdout(json(result.table));
  else {
    const { output } = cmd;
    await fileStep('write', output, () => io.writeText(output, json(result.table)), true);
  }
  return 0;
}

type Warnings = readonly { code: string; message: string }[];

/**
 * A `mermaid` with the plugins the command asks for (D589), resolved from the working
 * directory: `--autoload` first, then each `--plugin` in order. Returns the autoload warnings.
 */
async function withPlugins(
  cmd: Command,
  io: CliIo
): Promise<{ mermaid: Mermaid; warnings: Warnings }> {
  const mermaid = createMermaid();
  const warnings = cmd.autoload ? await autoloadPlugins(mermaid, io.cwd) : [];
  for (const name of cmd.plugins) await registerPlugin(mermaid, name, io.cwd);
  return { mermaid, warnings };
}

async function render(
  mermaid: Mermaid,
  cmd: Command,
  text: string
): Promise<RenderResult | TextRenderResult | StyledTextRenderResult> {
  const options = { format: cmd.format, config: CONFIG };
  await mermaid.prepare(text, options);
  return cmd.format === 'svg'
    ? mermaid.renderSync(text, { ...options, format: 'svg' })
    : mermaid.renderSync(text, {
        ...options,
        format: 'ascii',
        ascii: cmd.ascii,
        styled: cmd.styled,
      });
}

/** Writes `text` as a line. */
function line(write: (text: string) => void, text: string): void {
  write(text.endsWith('\n') ? text : `${text}\n`);
}

function warn(io: CliIo, prefix: string, warnings: Warnings): void {
  for (const w of warnings)
    line(io.stderr, printable(`${prefix}: warning ${w.code}: ${w.message}`));
}

/** `mermaid render` once its input and plugins are in hand: errors here are the diagram's. */
async function draw(
  cmd: Command,
  io: CliIo,
  text: string,
  plugins: { mermaid: Mermaid; warnings: Warnings }
): Promise<number> {
  const name = cmd.file ?? '<stdin>';
  // Before the render: a plugin that was skipped is the likely reason a render then fails.
  if (cmd.warnings) warn(io, 'mermaid', plugins.warnings);
  try {
    const result = await render(plugins.mermaid, cmd, text);
    if ('styledRows' in result) line(io.stdout, ansiRows(result.styledRows));
    else line(io.stdout, 'format' in result ? printable(result.text) : result.svg);
    if (cmd.warnings) warn(io, name, result.warnings);
    return 0;
  } catch (e) {
    line(io.stderr, printable(`${name}: ${e instanceof Error ? e.message : String(e)}`));
    return e instanceof MermaidError && e.code === 'UNSUPPORTED_FORMAT'
      ? EXIT_UNSUPPORTED
      : EXIT_ERROR;
  }
}

/** `mermaid render`: reading the input and the plugins fails the command, then it draws. */
async function renderCommand(cmd: Command, io: CliIo): Promise<number> {
  const { file } = cmd;
  const text =
    file === undefined
      ? await io.readStdin()
      : await fileStep('read', file, () => io.readText(file), false);
  return draw(cmd, io, text, await withPlugins(cmd, io));
}

/** Runs the command `argv` names and returns its exit code. */
export async function run(argv: string[], io: CliIo): Promise<number> {
  try {
    if (argv[0] === 'font-table') return await fontTable(argv.slice(1), io);
    const cmd = command(argv, io);
    if (cmd === 'help') {
      io.stdout(USAGE);
      return 0;
    }
    if (cmd === 'version') {
      line(io.stdout, VERSION);
      return 0;
    }
    return await renderCommand(cmd, io);
  } catch (e) {
    const hint = e instanceof UsageError ? "\nRun 'mermaid --help' for usage." : '';
    line(io.stderr, printable(`mermaid: ${(e as Error).message}${hint}`));
    return EXIT_ERROR;
  }
}
