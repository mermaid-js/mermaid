/**
 * The `mermaid` bin's commands in this process (D85, R-ASCII-4, D589, D895): `run` with argv and
 * an io that records what it writes. `cli.spec.ts` runs the real bin in a child process.
 */
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { brotliDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { FONT_TABLE_OPTIONS, RENDER_OPTIONS, run, type CliIo } from './cli-run.ts';
import { ansiRows } from './cli-color.ts';
import type { TextRole } from './index.ts';
import { VERSION } from './version.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const DIR = mkdtempSync(join(tmpdir(), 'mermaid-cli-run-'));
const FLOW = 'flowchart LR\n  A[Start] --> B(End)\n';
const FILE = join(DIR, 'flow.mmd');
writeFileSync(FILE, FLOW);
const DRAWN = [
  '┌───────┐      ╭─────╮',
  '│ Start ├─────►│ End │',
  '└───────┘      ╰─────╯',
  '',
].join('\n');
const FONTS = join(import.meta.dirname, 'font-table', '__fixtures__');
const TTF = join(FONTS, 'fixture-sans.ttf');
const HINT = "Run 'mermaid --help' for usage.";

it('uses only row boundaries to insert newlines into terminal output', () => {
  expect(ansiRows([[{ text: 'a\nb' }], [{ text: 'c' }]])).toBe('a�b\nc');
});

it('uses only declared terminal roles and nonnegative integer series indices', () => {
  const role = 'toString' as TextRole;
  expect(
    ansiRows([
      [
        { text: 'a', role },
        { text: 'b', role: 'axis', series: -1 },
      ],
    ])
  ).toBe('a\u001b[90mb\u001b[0m');
});

interface Outcome {
  code: number;
  stdout: string;
  stderr: string;
  written: Record<string, string>;
}

/** Runs `argv` with Node's file reads, `stdin` as standard input, and writes kept in memory. */
async function cli(argv: string[], options: Partial<CliIo> & { stdin?: string } = {}) {
  const out: Outcome = { code: 0, stdout: '', stderr: '', written: {} };
  const io: CliIo = {
    stdout: (text) => (out.stdout += text),
    stderr: (text) => (out.stderr += text),
    readStdin: () => Promise.resolve(options.stdin ?? ''),
    readText: (file) => readFile(file, 'utf8'),
    readBytes: (file) => readFile(file),
    writeText: (file, text) => {
      out.written[file] = text;
      return Promise.resolve();
    },
    columns: () => undefined,
    cwd: ROOT,
    brotli: (data, maxLength) => brotliDecompressSync(data, { maxOutputLength: maxLength }),
    parse: {
      render: (args) => parseArgs({ args, allowPositionals: true, options: RENDER_OPTIONS }),
      fontTable: (args) => parseArgs({ args, allowPositionals: true, options: FONT_TABLE_OPTIONS }),
    },
    ...options,
  };
  out.code = await run(argv, io);
  return out;
}

describe('run: help and version', () => {
  it('prints the usage for --help, also after font-table, and the version', async () => {
    const help = await cli(['--help']);
    expect(help).toMatchObject({ code: 0, stderr: '' });
    expect(help.stdout).toContain('mermaid render [file|-] --format ascii|svg');
    expect(help.stdout).toContain('mermaid font-table <font> [options]');
    expect(help.stdout).toContain('--ranges <list>');
    expect(await cli(['-v'])).toMatchObject({ code: 0, stdout: `${VERSION}\n`, stderr: '' });
  });
});

describe('run: font-table help', () => {
  it('prints the font-table help, with any font-table options before --help', async () => {
    const help = await cli(['font-table', '--help']);
    expect(help).toMatchObject({ code: 0, stderr: '' });
    expect(help.stdout).toMatch(/^mermaid font-table <font> \[options\]\n/);
    expect(help.stdout).not.toContain('--format ascii|svg');
    // The advance cap and the missing-glyph rule are documented.
    expect(help.stdout).toContain('up to 1295 thousandths of an em');
    expect(help.stdout).toContain('half an em');
    for (const argv of [
      ['font-table', TTF, '--ranges', 'greek', '--help'],
      ['font-table', TTF, '--bold', TTF, '--family', 'X', '-o', 'x.json', '-h'],
      ['font-table', join(DIR, 'missing.ttf'), '--help'],
    ])
      expect(await cli(argv), argv.join(' ')).toEqual({ ...help, written: {} });
  });
});

describe('run: render', () => {
  it('selects terminal styling by color mode, TTY and NO_COLOR (D931)', async () => {
    const args = ['render', FILE, '--format', 'ascii'];
    expect(await cli(args, { isTTY: true })).toMatchObject({ code: 0, stdout: DRAWN, stderr: '' });
    for (const [mode, isTTY, noColor, enabled] of [
      ['never', true, '', false],
      ['auto', false, '', false],
      ['auto', true, '', true],
      ['auto', true, '0', false],
      ['always', false, '1', true],
    ] as const) {
      const r = await cli([...args, '--color', mode], { isTTY, noColor });
      expect(r.stderr).toBe('');
      expect(r.stdout.includes(String.fromCharCode(27))).toBe(enabled);
      expect(
        r.stdout.replaceAll(new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g'), '')
      ).toBe(DRAWN);
    }
  });

  it('uses the literal author color and replaces terminal controls from labels', async () => {
    const args = ['render', '--format', 'ascii', '--color', 'always'];
    const r = await cli(args, { stdin: 'flowchart LR\n A["Hello\u0007"]\n style A color:#123456' });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(String.fromCharCode(27) + '[38;2;18;52;86m');
    expect(r.stdout).not.toContain(String.fromCharCode(7));
    expect(r.stdout).toContain('Hello');
  });

  it('draws a file, stdin and - as text, and svg', async () => {
    expect(await cli(['render', FILE, '--format', 'ascii'])).toMatchObject({
      code: 0,
      stdout: DRAWN,
      stderr: '',
    });
    expect((await cli(['render', '--format', 'ascii'], { stdin: FLOW })).stdout).toBe(DRAWN);
    expect((await cli(['render', '-', '--format', 'ascii'], { stdin: FLOW })).stdout).toBe(DRAWN);
    const svg = await cli(['render', FILE, '--format', 'svg']);
    expect(svg.code).toBe(0);
    expect(svg.stdout).toMatch(/^<svg[^>]*>.*<\/svg>\n$/s);
  });

  it('takes --charset and --width, auto from the terminal when it knows one', async () => {
    const ascii = await cli(['render', FILE, '--format', 'ascii', '--charset', 'ascii']);
    expect(ascii.stdout).not.toContain('┌');
    const args = ['render', FILE, '--format', 'ascii', '--width', 'auto', '--warnings'];
    // No terminal width: no limit.
    expect((await cli(args)).stderr).toBe('');
    const narrow = await cli(args, { columns: () => 5 });
    expect(narrow.stderr).toBe(
      `${FILE}: warning ASCII_TOO_WIDE: The drawing is 9 columns wide; ascii.maxWidth is 5.\n`
    );
    expect((await cli(args, { columns: () => Number.NaN })).stderr).toBe('');
    expect((await cli(['render', FILE, '--format', 'ascii', '--width', '5'])).stderr).toBe('');
  });

  it('exits 1 for a diagram error', async () => {
    const bad = await cli(['render', '--format', 'svg'], { stdin: 'flowchart LR\n  A -->\n' });
    expect(bad.code).toBe(1);
    expect(bad.stderr).toMatch(/^<stdin>: /);
    const thrown = await cli(['render', '--format', 'svg'], {
      stdin: 'not a diagram at all',
    });
    expect(thrown.code).toBe(1);
  });

  it('names a file it cannot read, without the usage hint', async () => {
    const missing = join(DIR, 'missing.mmd');
    const r = await cli(['render', missing, '--format', 'ascii']);
    expect(r).toMatchObject({
      code: 1,
      stdout: '',
      stderr: `mermaid: cannot read ${missing} (ENOENT)\n`,
    });
    const odd = await cli(['render', FILE, '--format', 'ascii'], {
      readText: () => Promise.reject(new Error('gone')),
    });
    expect(odd.stderr).toBe(`mermaid: cannot read ${FILE} (Error: gone)\n`);
  });

  it.each([
    [['render', FILE], '--format ascii|svg is required'],
    [['draw', FILE, '--format', 'ascii'], 'unknown command "draw"'],
    [[], 'missing command'],
    [['render', FILE, FILE, '--format', 'ascii'], 'render takes one file'],
    [['render', FILE, '--format', 'ascii', '--width', 'wide'], '--width must be'],
    [['render', FILE, '--format', 'ascii', '--width', '0'], '--width must be'],
    [['render', FILE, '--format', 'ascii', '--charset', 'ebcdic'], '--charset must be'],
    [
      ['render', FILE, '--format', 'ascii', '--color', 'bogus'],
      '--color must be never, auto or always',
    ],
    [['render', FILE, '--format', 'ascii', '--colour'], "Unknown option '--colour'"],
    [['render', FILE, '--format', 'png'], '--format must be ascii or svg, got "png"'],
  ])('exits 1 with the usage hint: %j', async (argv, message) => {
    const r = await cli(argv);
    expect(r.code).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain(message);
    expect(r.stderr).toContain(HINT);
  });
});

describe('run: render --plugin and --autoload (D589)', () => {
  const DIAGRAM = `export default {
    id: 'box', layoutKind: 'custom', formats: ['svg'],
    detector: (t) => t.trimStart().startsWith('box'),
    parse: (text) => ({ model: text.trim().slice(4), ast: { id: 'x', type: 'T', range: { start: 0, end: text.length } },
      diagnostics: [], symbols: [], statements: [] }),
    render(model, _l, ctx, w) {
      w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 10, 10] });
      w.open('text'); w.text('box: ' + model); w.close(); w.close();
    },
  };\n`;

  /** A project folder whose package.json lists `packages`, which its node_modules hold. */
  function project(packages: Record<string, Record<string, string>>, autoload = false): string {
    const dir = mkdtempSync(join(tmpdir(), 'mermaid-cli-run-app-'));
    const dependencies = Object.fromEntries(Object.keys(packages).map((n) => [n, '1.0.0']));
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'app', dependencies }));
    mkdirSync(join(dir, 'node_modules', '@mermaid-js'), { recursive: true });
    if (autoload)
      symlinkSync(
        join(ROOT, 'packages', 'plugin-autoload'),
        join(dir, 'node_modules', '@mermaid-js', 'plugin-autoload')
      );
    for (const [name, files] of Object.entries(packages))
      for (const [file, text] of Object.entries(files)) {
        mkdirSync(join(dir, 'node_modules', name), { recursive: true });
        writeFileSync(join(dir, 'node_modules', name, file), text);
      }
    return dir;
  }
  const box = {
    'package.json': JSON.stringify({
      name: 'mermaid-box',
      version: '1.0.0',
      type: 'module',
      main: './index.js',
    }),
    'index.js': DIAGRAM,
  };

  it('registers a --plugin package from the working directory, and fails for a missing one', async () => {
    const cwd = project({ 'mermaid-box': box });
    const r = await cli(['render', '--format', 'svg', '--plugin', 'mermaid-box'], {
      cwd,
      stdin: 'box hi',
    });
    expect(r).toMatchObject({ code: 0, stderr: '' });
    expect(r.stdout).toContain('box: hi');
    const unsupported = await cli(['render', '--format', 'ascii', '--plugin', 'mermaid-box'], {
      cwd,
      stdin: 'box hi',
    });
    expect(unsupported).toMatchObject({
      code: 2,
      stdout: '',
      stderr: '<stdin>: Diagram type "box" cannot be rendered as ascii.\n',
    });
    const missing = await cli(['render', '--format', 'svg', '--plugin', 'nope'], {
      cwd,
      stdin: 'box hi',
    });
    expect(missing.code).toBe(1);
    expect(missing.stderr).toMatch(/^mermaid: /);
  });

  it('writes the packages --autoload skipped with --warnings, and names a missing autoload', async () => {
    const broken = {
      'package.json': JSON.stringify({
        name: 'broken',
        version: '1.0.0',
        mermaid: { plugin: 'nonsense' },
      }),
    };
    const cwd = project({ broken }, true);
    const args = ['render', '--format', 'svg', '--autoload'];
    expect(await cli(args, { cwd, stdin: FLOW })).toMatchObject({ code: 0, stderr: '' });
    const loud = await cli([...args, '--warnings'], { cwd, stdin: FLOW });
    expect(loud.code).toBe(0);
    expect(loud.stderr).toMatch(/^mermaid: warning PLUGIN_SKIPPED: broken: /);
    const none = await cli(args, { cwd: project({}), stdin: FLOW });
    expect(none.code).toBe(1);
    expect(none.stderr).toContain('--autoload needs @mermaid-js/plugin-autoload');
  });
});

describe('run: font-table (D895)', () => {
  it('writes the table to stdout or to -o, and warnings to stderr', async () => {
    const r = await cli(['font-table', TTF, '--ranges', 'latin-ext', '--alias', 'Acme']);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({
      format: 2,
      family: 'fixture sans',
      aliases: ['acme'],
    });
    // Lists of names stay on one line, as Prettier writes them.
    expect(r.stdout).toContain('"aliases": ["acme"],');
    expect(r.stderr).toMatch(/^mermaid: warning: regular: no glyph for U\+0100–U\+024F;/);
    const out = join(DIR, 'table.json');
    const written = await cli(['font-table', TTF, '--weight', '400', '-o', out]);
    expect(written).toMatchObject({
      code: 0,
      stdout: '',
      stderr: 'mermaid: warning: the regular font has no wght axis; --weight 400 is ignored\n',
    });
    expect(JSON.parse(written.written[out] ?? '')).toMatchObject({ format: 1 });
  });

  it('adds a range named twice once', async () => {
    const twice = await cli(['font-table', TTF, '--ranges', 'latin-ext,greek,latin-ext']);
    const once = await cli(['font-table', TTF, '--ranges', 'latin-ext,greek']);
    expect(twice).toEqual(once);
    expect((JSON.parse(twice.stdout) as { ranges: unknown[] }).ranges).toHaveLength(2);
    expect(twice.stderr.split('\n').filter(Boolean)).toHaveLength(1);
  });

  it('reads --bold from its own file', async () => {
    const bold = join(FONTS, 'fixture-sans-bold.woff2');
    const r = await cli(['font-table', TTF, '--bold', bold]);
    expect(r.code).toBe(0);
    const table = JSON.parse(r.stdout) as { regular: string; bold: string };
    expect(table.bold).not.toBe(table.regular);
  });

  it.each([
    [['font-table'], 'font-table needs a font file'],
    [['font-table', TTF, TTF], 'font-table takes one font file; use --bold for bold'],
    [['font-table', join(DIR, 'missing.ttf')], 'cannot read'],
    [['font-table', TTF, '--bold', join(DIR, 'missing.ttf')], 'cannot read'],
    [['font-table', FILE], 'flow.mmd: not a TTF, OTF or WOFF2 font'],
    [
      ['font-table', TTF, '--ranges', 'klingon'],
      '--ranges takes latin-ext, greek, cyrillic, got "klingon"',
    ],
    [['font-table', TTF, '--weight', 'bold'], '--weight must be one or two weights'],
    [['font-table', TTF, '--weight', '1,2,3'], '--weight must be one or two weights'],
    [['font-table', TTF, '--family', 'A, B'], 'family must be one family name'],
    [['font-table', TTF, '--italic'], "Unknown option '--italic'"],
  ])('exits 1 with the usage hint: %j', async (argv, message) => {
    const r = await cli(argv);
    expect(r.code).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain(message);
    expect(r.stderr).toContain(HINT);
  });

  it('names an -o file it cannot write, as it names a file it cannot read', async () => {
    const out = join(DIR, 'no-such-dir', 'x.json');
    const failed = await cli(['font-table', TTF, '-o', out], {
      writeText: () => Promise.reject(Object.assign(new Error('nope'), { code: 'ENOENT' })),
    });
    expect(failed).toMatchObject({
      code: 1,
      stdout: '',
      stderr: `mermaid: cannot write ${out} (ENOENT)\n${HINT}\n`,
    });
  });
});
