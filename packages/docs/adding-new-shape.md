---
description: 'How node shapes work in Mermaid and how to add one: the shape definition, its name and aliases, the diagram tables that use it, its tests and its documentation.'
---

# Adding a node shape

This page explains how node shapes work and lists the steps to add one. It is for the shapes that flowcharts draw and that other diagram types share with them, such as block diagrams.

## How shapes work

A shape is a plain object that answers a few questions about geometry. It does not know which diagram draws it, what its label says or which theme is in use. The type is `Shape` in [`packages/shared/src/shapes/kit.ts`](../shared/src/shapes/kit.ts):

| Field | Required | What it gives |
| --- | --- | --- |
| `size(tw, th, p)` | Yes | The width and height of the shape for a label that measures `tw` by `th`, and how far the label is shifted from the centre (`dy`, and `dx` when it moves sideways) |
| `draw(w, W, H, a, line, p)` | Yes | Draws the shape `W` by `H`, centred on the origin, through the SVG writer `w`. `a` is the paint of the outline, `line` the paint of lines inside it |
| `inset(W, H, side, t, p)` | No | How far the outline is inside the box at one place on one side. Edges use it to end on the outline |
| `span(W, H, sideways)` | No | How much of a side the ends of several edges may spread along |
| `points(W, H, p)` | No | The outline as one polygon, as flat coordinates `[x0, y0, x1, y1, …]` about the centre, clockwise |
| `outline(W, H, p)` | No | The outline as several closed polygons, for a shape that is not one polygon |
| `noLabel`, `bare`, `symbol`, `plain`, `solid` | No | Flags: the shape has no label; it draws no fill; it has a fixed size and is never scaled up; its inner lines need a plain colour where the theme paints outlines with a gradient; it is a symbol drawn as solid ink, which a renderer may paint in the colour of the edges where the theme asks |

The shapes are in two files beside the kit. [`basic.ts`](../shared/src/shapes/basic.ts) holds the shapes that several diagram types draw. [`extended.ts`](../shared/src/shapes/extended.ts) holds the shapes that only flowcharts draw. Each shape is one named export.

A diagram package keeps its own table from shape names to shape objects and imports only the shapes it draws. The flowchart's table is in [`packages/diagram-flowchart/src/render/shapes.ts`](../diagram-flowchart/src/render/shapes.ts). The split into two files matters for size: the browser build loads code per file, so a block diagram that imports from `basic.ts` does not load the flowchart-only shapes.

A flowchart node goes through these steps:

```mermaid
flowchart TD
  src["Source text gives a node a shape name"] --> name["Parser checks the name against the list of shape names"]
  name --> canon["Renderer maps an alias to the name that is drawn"]
  canon --> measure["Label is measured: tw by th"]
  measure --> size["shape.size gives the box: W by H"]
  size --> layout["Layout places the boxes and routes edges to the box sides"]
  layout --> inset["shape.inset moves each edge end from the box side to the outline"]
  inset --> draw["shape.draw writes the outline through the SVG writer"]
```

**Size and padding.** Text is measured before layout, without a browser. The shape receives the measured label box and returns its own size. The padding comes in as `p`, a `Pads` object that the diagram fills from theme variables with `themePads(theme, padding)`. `p.node.x` and `p.node.y` are the padding of the plain rectangle on each side, `p.pad` is the diagram's own `padding` setting, and shapes with their own padding in the theme have their own entry (`p.stadium`, `p.hexagon`, `p.cylinder` and others). The kit has ready sizers: `box` for the plain rectangle's size, `grown(ex, ey)` for a box that is wider or taller by a fixed amount, `padded(pick)` for a shape with its own padding entry, and `fixed(w, h)` for a symbol.

**Where edges attach.** The layout knows only the box. It routes each edge to a point on a side of the box. The renderer then asks the shape how far the outline is inside the box at that point and moves the end of the edge in by that distance. `side` is 0 for the top, 1 for the right, 2 for the bottom and 3 for the left. `t` is the position along that side, measured from its middle. A rectangle needs no `inset`, because its outline is the box. `span` tells the layout how long the part of a side is that edge ends may share, so that two edges on the same side do not end at a corner or on a slanted part.

A layout engine can also put an edge end outside that span. For those ends the flowchart needs the true outline: it uses `outline` if the shape has it, else `points`, and falls back to `inset`. A shape with slanted or curved sides should therefore give `points` or `outline`. The kit helps here too: `polygonInset(points)` builds a correct `inset` from a polygon, and `ellipsePolygon` and `roundedRectPolygon` turn curves into polygons for `outline`.

**Drawing and the hand-drawn look.** Every outline, line and dot of a shape is written with the writer's `outline(role, tag, attrs)` method, not with `leaf`. A shape uses `open('g', …)` only to group and move such pieces. The role says what the element is: `node` for the outline of the shape, `divider` for a line inside it, `part` for a filled piece inside it, and `mark` for a small dot. Without a plugin, `outline` writes the plain SVG element. When the hand-drawn plugin is registered and switched on, the writer hands every outline to the plugin, which sketches it according to its role. A shape that draws through `outline` with the right roles therefore gets the hand-drawn look with no extra code, and it must not check the look itself. The kit's helpers (`poly`, `centred`, `drawRect`, `drawCircle`, `lines`) all call `outline` with the right role.

**Colours.** The diagram passes the paint in: `a` for the outline (fill, stroke, stroke width, and the author's `style` and `classDef` values) and `line` for inner lines. A shape spreads these into the attributes it writes and adds no colour of its own.

**Text output.** A flowchart can also be rendered as text (ASCII or Unicode box drawing). The text form of a shape is a row in the table in [`packages/shared/src/ascii/forms.ts`](../shared/src/ascii/forms.ts): which corners, sides and side marks its box has. A shape without a row is drawn as a plain box, and the render result carries one `ASCII_SHAPE` warning that lists such shapes.

## Rules

- **No DOM.** Shape code uses no browser global and no `node:` module. It runs in plain Node, in a worker and in the browser. ESLint enforces this in `packages/shared`.
- **SVG goes through the writer.** Never build markup as a string. Path data comes from `w.path()`, which returns a builder with `moveTo`, `lineTo`, `curveTo`, `quadTo`, `arcTo`, `close` and `done`.
- **No theme name and no look checks.** A shape never asks which theme is active or whether the look is hand-drawn. Every difference between themes is a theme variable that reaches the shape through `p` or through the paint.
- **No colours of its own.** Use `a` and `line`. For a filled dot inside a shape, fill with `line.stroke`.
- **Pure functions.** The same arguments give the same result. No state that changes between calls, no `Math.random`, no clock.
- **Geometry is centred.** `draw`, `points` and `outline` use coordinates about the centre of the box. The renderer moves the shape to its place.
- **`draw` and the outline agree.** What `points`, `outline` and `inset` describe is what `draw` writes. The tests check that edge ends lie on the drawn outline.

## Steps

The example adds a shape named `point-r`, a rectangle with a point on its right side, with the alias `pointed-rectangle`. The names are examples.

### 1. Open an issue first

A new shape adds a name to the flowchart syntax, and a released name cannot be removed without breaking the diagrams that use it. Describe the shape, its name, its aliases and what it means in a diagram, and wait for a maintainer to agree before you write code.

### 2. Write the shape

Add the shape to `packages/shared/src/shapes/extended.ts` if only flowcharts draw it, or to `basic.ts` if a second diagram type draws it too. Start from an existing shape that is close to yours. Two small ones from `extended.ts`:

```ts
export const notchedRect: Shape = {
  size: box,
  span: flat,
  draw: (w, W, H, a) => {
    const x = W / 2;
    const y = H / 2;
    poly(w, [-x + 10, -y, x, -y, x, y, -x, y, -x, -y + 10], a);
  },
};

export const triangle: Shape = {
  inset: /* @__PURE__ */ triInset(false),
  span: flat,
  size: (tw, th, p) => triSize(tw, th, false, p.pad),
  draw: (w, W, H, a) => poly(w, [0, -H / 2, W / 2, H / 2, -W / 2, H / 2], a),
};
```

The notched rectangle is sized as a plain rectangle and has no `inset`, because its notch is small. The triangle has its own size and an `inset` for its slanted sides.

The new shape, written the same way:

```ts
const pointedPoints = (W: number, H: number): number[] => {
  const x = W / 2;
  const y = H / 2;
  return [-x, -y, x - H / 4, -y, x, 0, x - H / 4, y, -x, y];
};

/** A rectangle with a point on its right side, a quarter of its height long. */
export const pointedRect: PolygonShape = {
  // The point takes H / 4 on the right, so the label moves left by half of that.
  size: (tw, th, p) => {
    const h = th + 2 * p.node.y;
    return { w: tw + 2 * p.node.x + h / 4, h, dy: 0, dx: -h / 8 };
  },
  span: flat,
  inset: /* @__PURE__ */ polygonInset(pointedPoints),
  points: pointedPoints,
  draw: (w, W, H, a) => poly(w, pointedPoints(W, H), a),
};
```

`PolygonShape`, `flat`, `poly` and `polygonInset` are imported from `./kit.ts`. The `/* @__PURE__ */` comment in front of a call at module level lets the bundler drop the shape from a build that does not use it. Add it wherever a shape property is the result of a function call.

If two shapes need the same helper, put the helper in `kit.ts`. Do not copy code between shape files or into a diagram package.

### 3. Give it a name and aliases

The names that `@{ shape: … }` accepts are in `SHAPE_GROUPS` in [`packages/shared/src/parser/flow-shapes.ts`](../shared/src/parser/flow-shapes.ts). Each entry is one shape: the first name is the short name that is drawn, the names after it are aliases. Add one entry:

```ts
['point-r', 'pointed-rectangle'],
```

A name must be lower case and must not contain `_`. The parser reports any other name as `UNKNOWN_SHAPE`. A few older names in the list break this rule. They are internal names and are not accepted in `@{ shape: … }`.

The flowchart needs the names nowhere else. Its editor support (completion and hover text) reads `SHAPE_GROUPS`, and the renderer builds its alias lookup from it.

The list is shared with agentflow, which accepts the same names as the flowchart and draws only some of the shapes. Once your name is in the list, an agentflow diagram that uses it is no longer rejected with `UNKNOWN_SHAPE`. It is drawn with a rounded rectangle in place of the shape, and reported as `SHAPE_UNSUPPORTED`.

### 4. Add it to the flowchart's table

In `packages/diagram-flowchart/src/render/shapes.ts`, import the shape and add a row to the table `S`. The key is the short name from step 3:

```ts
import { /* … */ pointedRect } from '@mermaid-js/shared/shapes/extended';

const S: Record<string, Shape> = {
  // …
  'point-r': pointedRect,
};
```

A name that is in `SHAPE_GROUPS` and has no row in `S` is drawn as a rectangle.

A diagram package imports only `@mermaid-js/core` and `@mermaid-js/shared`, never another diagram package. That is why the shape lives in `packages/shared` and not in the flowchart package.

### 5. Add it to the other tables that list shapes

- **The TALA layout.** [`packages/layout-tala/src/adapter/shapes.ts`](../layout-tala/src/adapter/shapes.ts) maps every flowchart shape to the kind of shape that layout engine works with. Add a row for the short name. A test fails for a shape name without a row. Use `'Square'` for anything box-like.
- **Text output.** If the shape should look different from a plain box in text output, add a row to `FORMS` in `packages/shared/src/ascii/forms.ts`. Without a row the shape is a plain box with a warning, which is the right result for most shapes.
- **Other diagram types.** If another diagram type should draw the shape, add it to that package's own table, for example [`packages/diagram-block/src/shapes/leaf.ts`](../diagram-block/src/shapes/leaf.ts) for block diagrams. The shape must then be in `basic.ts`. The spec `packages/bench/src/shape-chunks.spec.ts` lists which shape files each diagram type loads and fails when a type starts to load a file it did not load before. Update it only when that is what you intend.

No generated file lists the shapes. You do not need to run a generator for a new shape.

### 6. Write the tests

**Unit specs.** Shape geometry is tested in [`packages/diagram-flowchart/src/render/shapes.spec.ts`](../diagram-flowchart/src/render/shapes.spec.ts), through the table's lookups `shapeSize`, `shapeInset`, `shapeSpan` and `drawShape`. Assert numbers there: the size for a known label box, the label shift, and the elements `draw` writes.

```ts
it('sizes point-r as a rectangle plus a point of a quarter of its height', () => {
  expect(shapeSize('point-r', 100, 20, PADS)).toEqual({ w: 141, h: 36, dy: 0, dx: -4.5 });
});
```

The same file has tests that run over every shape in the table. One requires every drawn shape to have a `span` in both directions. Another checks, for the shapes in its `SPREAD` list, that edge ends along a side lie on the drawn outline. Add your shape's short name to `SPREAD` if its outline is not the box.

Specs in `packages/conformance` also draw every shape name: with gradient themes, and with the TALA layout, where every edge end must lie within one pixel of the outline. They pick the new name up from `SHAPE_GROUPS` without a change.

Run:

```bash
pnpm vitest run packages/shared/src/shapes packages/diagram-flowchart/src/render
pnpm vitest run packages/conformance/src/flowchart packages/conformance/src/tala
pnpm vitest run packages/bench/src/shape-chunks.spec.ts
pnpm --filter @mermaid-js/shared typecheck
pnpm --filter @mermaid-js/diagram-flowchart typecheck
pnpm eslint --quiet packages/shared/src/shapes packages/diagram-flowchart/src/render
```

**A fixture.** Every shape has one fixture in [`e2e/diagrams/flowchart/baseline/shapes/`](../../e2e/diagrams/flowchart/baseline/shapes), named after its short name. It shows the shape with one edge in and one edge out. Add `point-r.mmd`:

```
---
description: Shape 'point-r' (Pointed Rectangle) with an edge in and out
---
flowchart LR
  a[In] --> s@{ shape: point-r, label: "Pointed Rectangle" } --> b[Out]
```

The fixture is photographed by the visual tests and read by the conformance tests. Those compare every flowchart fixture with what Mermaid 12 did with the same source, and Mermaid 12 does not know a new shape name. Run the flowchart conformance tests after you add the fixture and follow what they report. [Testing](./community/testing.md) explains recorded differences and how to update the recorded answers.

Look at the result in the dev explorer (`pnpm dev`, then open the fixture under `/dev/`), in a top-down and a left-to-right flowchart, with a short and a long label, and with edges on all four sides. Check the text output and the hand-drawn look if you can.

[Testing](./community/testing.md) describes all kinds of test, how visual differences are reviewed and what to say about them in the pull request.

### 7. Check the size

Flowchart shapes are part of what a page loads to draw a flowchart, and CI enforces a limit on that size. The bench job on your pull request reports the size with your change. If it reports that the limit is exceeded, reuse more of the kit's helpers and say so in the pull request. Do not change the limit.

### 8. Document it and add a changeset

Add a section for the shape to the user documentation in [`packages/docs/syntax/flowchart.md`](./syntax/flowchart.md), beside the other shapes, with its meaning, its short name, its aliases and a small example. The table of all shapes on that page is generated: add a row for the shape to `FLOWCHART_SHAPES` in `packages/docs/.vitepress/virtualIncludes.ts`.

Then add a changeset, which is the note that becomes the changelog entry:

```bash
pnpm changeset
```

Select the published packages you changed (`@mermaid-js/shared` and `@mermaid-js/diagram-flowchart`) and write one line for users, for example "Flowchart: add the `point-r` shape (pointed rectangle)". Never edit a version number or a changelog file by hand.

## Shapes from outside the repository

A plugin cannot add a shape to flowcharts. The flowchart's table of shapes and the list of accepted names are fixed in the packages, and no plugin hook adds to them. A new flowchart shape is a change to this repository.

Two things are possible from outside:

- An extension plugin can change how every outline is drawn. It provides an `outline` drawer, and the writer calls it for each `outline(role, tag, attrs)` a diagram writes. The hand-drawn plugin works this way. It changes the look of all shapes and adds none.
- A diagram plugin for your own diagram type draws whatever its renderer draws, with its own shapes.

See the [plugin makers guide](./community/plugin-makers-guide.md) for both.

## If you know v12

In v12 a shape was a function that received a D3 selection and a node, measured its label in the DOM, appended SVG elements, and set `node.intersect`. Now a shape is a set of pure functions: `size` replaces the label and bounding-box helpers, `inset` and `points` replace `intersect`, and `draw` writes through the SVG writer. The shape no longer calls roughjs: the hand-drawn look is applied by the writer.
