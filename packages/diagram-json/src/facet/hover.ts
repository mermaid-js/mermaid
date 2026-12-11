/**
 * JSON diagram hover (DESIGN §4.5, D93): the header and the names `true`, `false` and `null`
 * show the one-line doc of the grammar file (`generated/docs.ts`). A class name shows its
 * `classDef`, and a path of `class` or `style` shows the value it names (#1530). Never a preview.
 */
import type { DocumentView, Hover, HoverTarget, Range } from '@mermaid-js/core/parser-kit';
import {
  classDefHover,
  code,
  covers,
  keywordHover,
  plural,
  span,
} from '@mermaid-js/shared/parser/facet';
import { jsonDocs } from '../generated/docs.ts';
import { yamlDocs } from '../generated/yaml.docs.ts';
import type { JsonModel } from '../model.ts';
import type { JsonDocument } from '../parser/ast.ts';
import { detectYaml } from '../parser/detect.ts';
import { readPath } from '../parser/path.ts';
import { T } from '../parser/tokens.ts';
import { definedClasses } from './classes.ts';
import { describeValue, documentPaths, pathList } from './paths.ts';

/** The name under `offset` in a comma-separated `ClassNames` token, with its range. */
function nameAt(
  text: string,
  range: Range,
  offset: number
): { name: string; at: Range } | undefined {
  let from = range.start;
  for (const name of text.slice(range.start, range.end).split(',')) {
    const at = span(from, from + name.length);
    if (covers(offset, at)) return { name, at };
    from = at.end + 1;
  }
  return undefined;
}

function classHover(name: string, at: Range, doc: DocumentView<JsonDocument>): Hover {
  const { text, result } = doc;
  const tokens = result.tokens;
  const styles = definedClasses(text, tokens).find((c) => c.name === name)?.styles;
  let given = 0;
  if (tokens) {
    for (let i = 0; i < tokens.length; i++) {
      if (tokens.kind[i] === T.ClassName && text.slice(tokens.start[i], tokens.end[i]) === name) {
        given++;
      }
    }
  }
  const used =
    given === 0 ? 'No `class` statement uses it.' : `Used by ${plural(given, 'class statement')}.`;
  return { range: at, contents: classDefHover('class', name, styles, used) };
}

function pathHover(
  text: string,
  range: Range,
  offset: number,
  doc: DocumentView<JsonDocument>
): Hover | undefined {
  const written = pathList(text, range).find((p) => covers(offset, p.range));
  const root = (doc.result.model as JsonModel).root;
  if (!written || !root) return undefined;
  const path = readPath(written.text);
  const value =
    typeof path === 'string' ? documentPaths(root).find((p) => p.path === path)?.value : undefined;
  const what = value ? `Value: ${describeValue(value)}.` : 'No value has this path.';
  return { range: written.range, contents: `**path** ${code(written.text)}\n\n${what}` };
}

function isYamlDoc(doc: DocumentView<JsonDocument>): boolean {
  const header = doc.result.ast.children[0];
  return (
    (header?.type === 'Header' &&
      /^yaml(?:-beta)?$/.test(doc.text.slice(header.range.start, header.range.end))) ||
    detectYaml(doc.text)
  );
}

export function jsonHover(at: HoverTarget, doc: DocumentView<JsonDocument>): Hover | undefined {
  const t = at.token;
  if (!t) return undefined;
  if (t.kind === T.ClassNames || t.kind === T.ClassName) {
    const n = nameAt(doc.text, t.range, at.offset);
    return n ? classHover(n.name, n.at, doc) : undefined;
  }
  if (t.kind === T.Paths || t.kind === T.Path || t.kind === T.FoldPath)
    return pathHover(doc.text, t.range, at.offset, doc);
  const docs = isYamlDoc(doc) ? yamlDocs : jsonDocs;
  return keywordHover(doc.text, at.offset, t.range, undefined, docs[t.kind]);
}
