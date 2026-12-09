# Ready-made font tables

Each `<name>.json` here is a `fontTables` entry (D645, D895) made by hand from a font the repository does not hold. `pnpm gen:fonts` copies it to `packages/mermaid/src/generated/fonts/`, with the tables it generates, and `mermaid` publishes it as `mermaid/fonts/<name>.json`. Pass it to `initialize({ fontTables: [table] })` to measure that font in Node and under `deterministic: true`. The tables hold advance widths and vertical metrics only, no font data.

They are made with `mermaid font-table`; do not edit them by hand. After remaking one, run `pnpm gen:fonts`.

## recursive.json

Recursive, from the variable font `Recursive[CASL,CRSV,MONO,slnt,wght].ttf` in [google/fonts](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/recursive) at commit `1179807583d55291a13604e30b6affd988d08bb4` (SHA-256 `653221ca467f4732fe6856ac493f6c409e9f56a7674abe36b2364acc89796f7c`, upstream [arrowtype/recursive](https://github.com/arrowtype/recursive) at `071fc21f2177`, SIL Open Font License 1.1). The regular column is read at weight 400 and the bold column at weight 600, because the redux themes draw at 600 and the measurer treats 600 and up as bold. The other axes stay at their defaults (Sans, Linear). Recursive keeps its advance widths across weights, so the two columns are equal.

From the repository root, with the font downloaded to `Recursive.ttf`:

```bash
node --import tsx --conditions=mermaid-source packages/mermaid/src/cli.ts font-table Recursive.ttf \
  --weight 400,600 --family 'recursive variable' --alias recursive -o tools/gen-metrics/fonts/recursive.json
```

With the published package, the command is `npx mermaid font-table Recursive.ttf --weight 400,600 --family 'recursive variable' --alias recursive`.
