import { drawText as drawTextDiagram } from '@mermaid-js/core';
import { json as jsonPlugin } from './plugin.ts';
import { ascii } from './ascii.ts';
import { describe, expect, it } from 'vitest';
import { cellsOf } from '@mermaid-js/shared/ascii';
import { cells, context, draw, text } from './ascii/json.fixtures.ts';

// The JSON diagram's `ascii` hook (#1532, D76, D82, D793, D842), called through the `./ascii`
// entry as the pipeline does: boxes are frames with their header and aligned rows, and in LR and
// RL each edge leaves from its row on the frame's side.

const lines = (...rows: string[]): string => rows.join('\n');

describe('boxes', () => {
  it('draws a flat object as a frame headed by the title, keys and values in two columns', async () => {
    const src =
      '---\ntitle: Apple\n---\njson\n{ "name": "Apple", "calories": 52, "ripe": true, "origin": null }';
    expect(await text(src)).toBe(
      lines(
        '┌─────────────────┐',
        '│ Apple           │',
        '├─────────────────┤',
        '│ name      Apple │',
        '│ calories  52    │',
        '│ ripe      true  │',
        '│ origin    null  │',
        '└─────────────────┘'
      )
    );
  });

  it('draws a top-level scalar as a one-row box with no key column', async () => {
    expect(await text('json\n"hello"')).toBe(lines('┌───────┐', '│ hello │', '└───────┘'));
  });

  it('counts wide characters as two cells, and shows a control character as its escape', async () => {
    expect(await text('json\n{ "名前": "りんご", "x": "a\\tb" }')).toBe(
      lines('┌──────────────┐', '│ 名前  りんご │', '│ x     a\\tb   │', '└──────────────┘')
    );
  });

  it('wraps a value at json.maxValueWidth (px over the cell width), the key on the middle line', async () => {
    const src =
      '---\nconfig:\n  json:\n    maxValueWidth: 80\n---\njson\n{ "note": "one two three four five", "n": 1, "more": { "a": 1 } }';
    expect(await text(src)).toBe(
      lines(
        '┌──────────────────┐',
        '│       one two    │    ┌──────┐',
        '│ note  three four │ ┌──┤ more │',
        '│       five       │ │  ├──────┤',
        '│ n     1          │ │  │ a  1 │',
        '│ more  {1 key}    ├─┘  └──────┘',
        '└──────────────────┘'
      )
    );
  });

  it('draws a root without a title with no header, and summaries and empty values inline', async () => {
    const t = await text('json\n{ "a": [], "b": {}, "c": "x" }');
    expect(t).toBe(lines('┌────────┐', '│ a  [ ] │', '│ b  { } │', '│ c  x   │', '└────────┘'));
  });
});

describe('edges', () => {
  const nested = 'json\n{ "name": "Apple", "details": { "type": "Pome" }, "ripe": true }';

  it('leaves from its row on the frame side in LR and enters the child at its header', async () => {
    expect(await text(nested)).toBe(
      lines(
        '┌──────────────────┐    ┌────────────┐',
        '│ name     Apple   │ ┌──┤ details    │',
        '│ details  {1 key} ├─┘  ├────────────┤',
        '│ ripe     true    │    │ type  Pome │',
        '└──────────────────┘    └────────────┘'
      )
    );
  });

  it('leaves from the left side in RL', async () => {
    expect(await text(nested.replace('json\n', 'json\ndirection RL\n'))).toBe(
      lines(
        '┌────────────┐    ┌──────────────────┐',
        '│ details    ├──┐ │ name     Apple   │',
        '├────────────┤  └─┤ details  {1 key} │',
        '│ type  Pome │    │ ripe     true    │',
        '└────────────┘    └──────────────────┘'
      )
    );
  });

  it('forks the items of an array that fans out from their one row', async () => {
    expect(await text('json\n{ "id": 1, "items": [ { "a": 1 }, { "b": 2 }, { "c": 3 } ] }')).toBe(
      lines(
        '                        ┌──────────┐',
        '                     ┌──┤ items[0] │',
        '                     │  ├──────────┤',
        '                     │  │ a  1     │',
        '                     │  └──────────┘',
        '                     │',
        '┌──────────────────┐ │',
        '│ id     1         │ │  ┌──────────┐',
        '│ items  [3 items] ├─┼──┤ items[1] │',
        '└──────────────────┘ │  ├──────────┤',
        '                     │  │ b  2     │',
        '                     │  └──────────┘',
        '                     │',
        '                     │',
        '                     │  ┌──────────┐',
        '                     └──┤ items[2] │',
        '                        ├──────────┤',
        '                        │ c  3     │',
        '                        └──────────┘'
      )
    );
  });

  it('gives each row its own column, ordered so that rows going up and down do not cross', async () => {
    const out = await text(
      'json\n{ "a": { "x": 1 }, "b": { "y": 2 }, "c": { "z": { "deep": true } } }'
    );
    expect(out).toBe(
      lines(
        '                   ┌──────┐',
        '               ┌───┤ a    │',
        '               │   ├──────┤',
        '               │   │ x  1 │',
        '               │   └──────┘',
        '               │',
        '┌────────────┐ │',
        '│ a  {1 key} ├─┘   ┌──────┐',
        '│ b  {1 key} ├─────┤ b    │',
        '│ c  {1 key} ├───┐ ├──────┤',
        '└────────────┘   │ │ y  2 │',
        '                 │ └──────┘',
        '                 │',
        '                 │',
        '                 │ ┌────────────┐    ┌────────────┐',
        '                 └─┤ c          │ ┌──┤ z          │',
        '                   ├────────────┤ │  ├────────────┤',
        '                   │ z  {1 key} ├─┘  │ deep  true │',
        '                   └────────────┘    └────────────┘'
      )
    );
  });

  it('draws the items of a top-level array from their index rows', async () => {
    expect(await text('json\n[1, { "a": 2 }]')).toBe(
      lines(
        '┌────────────┐    ┌──────┐',
        '│ 0  1       │ ┌──┤ $[1] │',
        '│ 1  {1 key} ├─┘  ├──────┤',
        '└────────────┘    │ a  2 │',
        '                  └──────┘'
      )
    );
  });
});

describe('options', () => {
  const src = 'json\n{ "name": "Apple", "details": { "type": "Pome" } }';

  it('has an ascii charset', async () => {
    expect(await text(src, { charset: 'ascii' })).toBe(
      lines(
        '+------------------+    +------------+',
        '| name     Apple   | +--+ details    |',
        '| details  {1 key} +-+  +------------+',
        '+------------------+    | type  Pome |',
        '                        +------------+'
      )
    );
  });

  it('spaces the ranks out with roomy padding, rows staying one line each', async () => {
    expect(await text(src, { padding: 'roomy' })).toBe(
      lines(
        '┌──────────────────┐     ┌────────────┐',
        '│ name     Apple   │ ┌───┤ details    │',
        '│ details  {1 key} ├─┘   ├────────────┤',
        '└──────────────────┘     │ type  Pome │',
        '                         └────────────┘'
      )
    );
  });
});

describe('warnings (D82)', () => {
  it('draws TB from the middle of the box, and says so once, naming the direction statement', async () => {
    const { text: out, warnings } = await draw(
      'json\ndirection TB\n{ "name": "Apple", "details": { "type": "Pome" } }'
    );
    expect(out).toBe(
      lines(
        '┌──────────────────┐',
        '│ name     Apple   │',
        '│ details  {1 key} │',
        '└─────────┬────────┘',
        '          │',
        '          │',
        '          │',
        '          │',
        '   ┌──────┴─────┐',
        '   │ details    │',
        '   ├────────────┤',
        '   │ type  Pome │',
        '   └────────────┘'
      )
    );
    expect(warnings.map((w) => [w.code, (w as { feature?: string }).feature])).toEqual([
      ['ASCII_DROPPED', 'ports'],
    ]);
    expect((warnings[0] as { astIds?: string[] }).astIds).toEqual(['direction:1']);
  });

  it('does not warn in TB without edges, nor in LR', async () => {
    expect((await draw('json\ndirection BT\n{ "name": "Apple" }')).warnings).toEqual([]);
    expect((await draw('json\n{ "a": { "b": 1 } }')).warnings).toEqual([]);
  });
});

/**
 * Every fixture in LR and RL (#1532): no route runs through a frame, no two rows' routes meet
 * (the routes of one row fork from one line), each route starts beside its row's line on the
 * frame's side and ends beside its child's header line. Vite's `import.meta.glob` reads the
 * fixtures, so the package needs no Node types.
 */
type RawGlob = (
  pattern: string,
  options: { query: '?raw'; import: 'default'; eager: true }
) => Readonly<Record<string, string>>;

const SOURCES = (import.meta as ImportMeta & { glob: RawGlob }).glob(
  '../../../e2e/diagrams/json/**/*.mmd',
  { query: '?raw', import: 'default', eager: true }
);

/** `src` with its `direction` statements replaced by `direction dir`, after the header. */
const directed = (src: string, dir: string): string =>
  src
    .replace(/^direction\s+\w+\s*$/gm, '')
    .replace(/^(\s*json(?:-beta)?)\s*$/m, `$1\ndirection ${dir}`);

describe('routes over the fixtures', () => {
  const cases = Object.keys(SOURCES).flatMap((f) => ['LR', 'RL'].map((d) => [f, d] as const));

  it('has fixtures', () => expect(cases.length).toBeGreaterThan(10));

  it.each(cases)('%s in %s', async (file, dir) => {
    const { json, drawing } = await cells(directed(SOURCES[file]!, dir));
    const inBox = (x: number, y: number): boolean =>
      [...drawing.rects.values()].some(
        (r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height
      );
    const owner = new Map<string, string>();
    const problems: string[] = [];
    for (const view of json.boxes) {
      const from = drawing.rects.get(view.id)!;
      view.rows.forEach((row, i) => {
        for (const child of row.row.children ?? []) {
          const id = `edge:${child}`;
          const route = drawing.routes.get(id)!;
          const to = drawing.rects.get(child)!;
          const first = route.points[0]!;
          const last = route.points[route.points.length - 1]!;
          const side = dir === 'LR' ? from.x + from.width : from.x - 1;
          const into = dir === 'LR' ? to.x - 1 : to.x + to.width;
          if (first.x !== side || first.y !== from.y + row.y + Math.floor((row.height - 1) / 2))
            problems.push(`${id} start`);
          if (last.x !== into || last.y !== to.y + 1) problems.push(`${id} end`);
          for (const c of cellsOf(route.points)) {
            if (inBox(c.x, c.y)) problems.push(`${id} through a box at ${c.x},${c.y}`);
            const key = `${c.x},${c.y}`;
            const port = `${view.id} ${i}`;
            const was = owner.get(key);
            if (was !== undefined && was !== port) problems.push(`${id} meets ${was} at ${key}`);
            owner.set(key, port);
          }
        }
      });
    }
    expect(problems).toEqual([]);
  });
});

describe('folded rows (#1527)', () => {
  it('draws a folded row as `+` before its summary, with no edge and no box', async () => {
    const src =
      'json\nmore@{ view: collapsed }\n{ "name": "Apple", "more": { "a": 1 }, "tags": { "b": 2 } }';
    expect(await text(src)).toBe(
      lines(
        '┌─────────────────┐    ┌──────┐',
        '│ name  Apple     │ ┌──┤ tags │',
        '│ more  + {1 key} │ │  ├──────┤',
        '│ tags  {1 key}   ├─┘  │ b  2 │',
        '└─────────────────┘    └──────┘'
      )
    );
  });
});

describe('a folded fan-out item (#1528, D834)', () => {
  it('draws the stub as its header after `+`, with no rule and no rows, still joined', async () => {
    const src = 'json\nitems[0]@{ view: collapsed }\n{ "items": [ { "a": 1 }, { "b": 2 } ] }';
    const out = await text(src);
    expect(out).toContain('+ items[0]');
    expect(out).toContain('items[1]');
    expect(out).not.toContain('a  1');
    expect(out).toContain('b  2');
    expect(out).toMatch(/\+ items\[0\] ?│/);
  });
});

describe('YAML aliases in text output (#1632, D870)', () => {
  it('drops collection alias edges with one ASCII_DROPPED (aliases) warning while keeping *name text', async () => {
    const src = [
      'yaml',
      'services:',
      '  db: &db',
      '    image: postgres',
      '  replica: *db',
      '  second: *db',
      '',
    ].join('\n');
    const { text: out, warnings } = await draw(src);
    expect(out).toContain('replica  *db');
    expect(out).toContain('second   *db');
    expect(out).toContain('image  postgres');
    expect(warnings.map((w) => [w.code, (w as { feature?: string }).feature])).toEqual([
      ['ASCII_DROPPED', 'aliases'],
    ]);
    expect((warnings[0] as { astIds?: string[] }).astIds).toEqual([
      'services.replica',
      'services.second',
    ]);
  });

  it('draws scalar, empty-collection, and folded aliases without ASCII_DROPPED (aliases)', async () => {
    const src = [
      '---',
      'config:',
      '  json:',
      '    collapseDepth: 1',
      '---',
      'yaml',
      's: &s hello',
      'eo: &eo {}',
      'ea: &ea []',
      'nested:',
      '  sub: &sub',
      '    a: 1',
      'useS: *s',
      'useEo: *eo',
      'useEa: *ea',
      'useSub: *sub',
      '',
    ].join('\n');
    const { text: out, warnings } = await draw(src);
    expect(out).toContain('hello (*s)');
    expect(out).toContain('{ } (*eo)');
    expect(out).toContain('[ ] (*ea)');
    expect(out).toContain('useSub  *sub');
    expect(warnings).toEqual([]);
  });
});

it('lays the public JSON text pipeline out once, on the cell grid', async () => {
  const { ctx, model } = await context('json\n{"outer":{"value":1}}', {});
  const grids: (number | undefined)[] = [];
  drawTextDiagram(jsonPlugin, ascii, model, {
    ...ctx,
    layout(graph) {
      grids.push(graph.grid);
      return ctx.layout(graph);
    },
    limits: { ...ctx.limits, maxOutputLength: 1_000_000 },
  });
  expect(grids).toEqual([1]);
});
