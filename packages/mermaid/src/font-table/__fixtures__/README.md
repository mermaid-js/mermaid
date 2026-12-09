# Font-table fixture fonts

Small subsets of open fonts, for the specs of `mermaid font-table` (D895, mermaid-js/mermaid-v13#1693). They are test data only: `src/` is not published. Each is a modified version under the SIL Open Font License 1.1, renamed to a `Fixture …` family because Source Sans reserves its name; the licence texts are beside them.

| File | Source | Licence | What it is |
| --- | --- | --- | --- |
| `fixture-sans.ttf` | Arimo `ofl/arimo/Arimo[wght].ttf` | OFL 1.1, [OFL-arimo.txt](OFL-arimo.txt) | Static TrueType at wght 400: ASCII, Latin-1, Greek and Cyrillic, outlines emptied (only advances are read) |
| `fixture-sans-bold.woff2` | the same Arimo | OFL 1.1, [OFL-arimo.txt](OFL-arimo.txt) | WOFF2 at wght 700: ASCII and Latin-1 with outlines; `glyf`, `loca` and `hmtx` transformed |
| `fixture-cff.otf` | Source Sans 3 `OTF/SourceSans3-Regular.otf` | OFL 1.1, [OFL-source-sans.txt](OFL-source-sans.txt) | OpenType with CFF outlines: ASCII and Latin-1 |
| `fixture-var.ttf` | the same Arimo | OFL 1.1, [OFL-arimo.txt](OFL-arimo.txt) | Variable, axis `wght` 400–700, with `HVAR`: a–z and the sample's Latin-1 (its accented letters are composite glyphs) |
| `fixture-var-gvar.ttf` | the same Arimo | OFL 1.1, [OFL-arimo.txt](OFL-arimo.txt) | `fixture-var.ttf` without `HVAR`: advances come from `gvar`'s phantom points |
| `fixture-var-gvar.woff2` | the same Arimo | OFL 1.1, [OFL-arimo.txt](OFL-arimo.txt) | `fixture-var-gvar.ttf` as WOFF2 with `glyf`, `loca` and `hmtx` transformed |
| `fixture-recursive.ttf` | Recursive `ofl/recursive/Recursive[CASL,CRSV,MONO,slnt,wght].ttf` | OFL 1.1, [OFL-recursive.txt](OFL-recursive.txt) | Variable, axes `MONO` and `wght` (CASL, CRSV and slnt pinned at their defaults), with `avar` and `HVAR`: a–z and the sample's Latin-1. Its sans advances do not change with `wght`; `MONO`'s do |

`expected.json` holds each font's own advances, in font units, for the code points of a sample string, as fontTools reads them: at the default instance, and for the variable fonts at the instances fontTools' instancer makes (`400` is wght 400; `MONO=1,wght=400` names more axes). The specs compare the generated tables with it.

## Sources

- Arimo and Recursive: [google/fonts](https://github.com/google/fonts) at commit `1179807583d55291a13604e30b6affd988d08bb4`. `Arimo[wght].ttf` has SHA-256 `e43898b143ec826ac8cb4034816458a7047fbe0836558de2a1f8c6223ae3e0ca`, `Recursive[CASL,CRSV,MONO,slnt,wght].ttf` `653221ca467f4732fe6856ac493f6c409e9f56a7674abe36b2364acc89796f7c`.
- Source Sans 3: the npm package [`source-sans@3.52.0`](https://www.npmjs.com/package/source-sans), `OTF/SourceSans3-Regular.otf`, SHA-256 `08df266400933d3178d081a45f94a08814c3e55b4b7dd2e0ff69cb1329f13ab6`.

## Making them again

With Python 3.9 or newer, in a scratch directory outside the repository:

```bash
python3 -m venv venv && ./venv/bin/pip install fonttools==4.60.2 brotli
./venv/bin/python -I make_fixtures.py Arimo[wght].ttf SourceSans3-Regular.otf \
  'Recursive[CASL,CRSV,MONO,slnt,wght].ttf' <this folder>
```

fontTools and Brotli are used only here, never by the repository's code or tests.
