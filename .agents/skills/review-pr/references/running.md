# Running a pull request's code

Run the code when the PR changes parsing, layout, rendering or theming. Do it before the close reading: what fails tells you which lines to read. It takes about ten minutes.

## Set up

Use a throwaway worktree in a temporary folder outside the checkout, never the current checkout. A self-check of the current branch runs in place.

```bash
git fetch <remote> <headRefOid>
git worktree add --detach <tmp>/review-pr-<n> <headRefOid>
cd <tmp>/review-pr-<n> && pnpm install --frozen-lockfile
```

`<remote>` is the git remote that points to `mermaid-js/mermaid`. The base to compare with is `git merge-base <headRefOid> <baseRefOid>`.

## Render

- Put the scratch script inside a package folder of the worktree, so that workspace imports resolve, and run it from there:

  ```bash
  pnpm exec tsx --conditions=mermaid-source scratch.ts
  ```

  Without `--conditions=mermaid-source` the imports resolve to `dist/`, which is not built.

- For fixtures and ordinary inputs, call `renderDiagram` from `packages/dev/src/adapter.ts`: it has every dev plugin registered. `packages/dev/src/cli/visual-hashes.ts` is a working example.
- For the public API, use `createMermaid()` from `mermaid`. Read the signatures of `render` and `renderSync` in `packages/mermaid/src/api.ts` first; do not guess them.
- Write results to a file. In a spec, the vitest setup swallows `console.log`.

## What to render

- The fixtures the PR adds or changes.
- The same inputs on the base and on the head, to see what changed and that nothing else did.
- Inputs of your own that stress the change. The empty case, one item, many items; long and multi-line labels; a label on every edge; nesting; each direction; each theme the change names.
- For layout: a cycle, a diamond, a self-loop; an edge to a group; an empty group; a group with a wide title; a group whose members are far apart in the graph; a group that holds a parent and a grandchild but not the child between them.
- The graphs the diagram types really produce (flowchart, state, class), not only hand-built ones. A spec that builds its own graph can pass on values no diagram ever sends.

## What to look at

- **Geometry, from the model.** Reading SVG text does not scale. Wrap the layout loader so that each call records its `LayoutGraph` and `LayoutModel`, then check the model. `validateLayout` from `@mermaid-js/core/layout` reports overlapping nodes. Add what the change calls for: a non-member inside a group's box, a member outside it, a title against a node, a node outside the bounds, an edge through a node, a size out of proportion to the content.

  ```ts
  mermaid.registerLayoutLoaders(
    loaders.map((entry) => ({
      ...entry,
      loader: async () => {
        const engine = await entry.loader();
        return (graph, config) => {
          const model = engine(graph, config);
          seen.push({ graph, model });
          return model;
        };
      },
    }))
  );
  ```

- **Diagnostics.** Malformed input gives warnings and errors, and nothing throws.
- **CSS variables.** Read the emitted `var(--mermaid-…)` chains. They are what a browser draws, and a spec that sets `cssVariables: false` does not see them. Check that a variable a host page sets still reaches the element.
- **The picture**, when numbers are not enough. `pnpm dev` and the browser show any fixture. On macOS, `qlmanage -t -s 1600 -o <dir> file.svg` turns an SVG into a PNG.

## Hostile input

For a parser or a reader of files: mutate bytes of the PR's fixtures a few thousand times and sort the outcomes into the tool's own error, another error, wrong output and no return. Then craft the inputs that mutation will not find: a count or length at its maximum, an offset past the end, a size field of zero that makes a loop read the same bytes again, a compressed stream that expands to gigabytes. Run each with a time limit and watch the memory.

## Cost

`maxSourceLength` stops text input at about 1,000 nodes, so call the engine or the function directly with generated input at n, 2n and 4n, and report the ratio of the times, never the times alone. Report a cost only with the input that shows it.

## Which code is at fault

Switch off the suspect pass in the worktree and run again. When the failure goes away, the pass causes it; say so in the finding.

## Does the test pin the change

- **A fix:** the new test fails on the base. `git checkout <base> -- <changed source files>`, run the spec, then `git checkout <headRefOid> -- <the same files>`. (pitfalls #27)
- **A feature or a new package:** there is no base to fail on. Ask instead whether the specs assert the result (positions, membership, diagnostics) on the graphs the diagrams produce, and whether one of your failing inputs would have been caught.
- **A snapshot:** run its spec at the head without `-u`. It passes when the snapshot matches the source.

## Which fixtures the change reaches

Run the `visual:hashes` commands of AGENTS.md, "Before you add a visual test", with the base checked out in a second worktree. The paths in the result name the tier, so the list shows what the nightly tiers will change.

## Clean up

```bash
git worktree remove --force <tmp>/review-pr-<n> && git worktree prune
```
