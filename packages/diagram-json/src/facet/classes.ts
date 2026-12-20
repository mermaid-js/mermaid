/**
 * The classes a document defines (#1530): read from the token stream, so a document that does
 * not parse yet still offers its `classDef` names.
 */
import { Kind, type TokenStream } from '@mermaid-js/core/parser-kit';
import { T } from '../parser/tokens.ts';

/** A class name and the styles of its `classDef`s, in order. */
export interface DefinedClass {
  readonly name: string;
  readonly styles: readonly string[];
}

/** The `classDef` names of `tokens`, in the order they first appear, with their styles. */
export function definedClasses(text: string, tokens: TokenStream | undefined): DefinedClass[] {
  const byName = new Map<string, string[]>();
  if (!tokens) return [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens.kind[i] !== T.ClassNames) continue;
    const names = text.slice(tokens.start[i], tokens.end[i]).split(',');
    let j = i + 1;
    while (j < tokens.length && tokens.kind[j] === Kind.Space) j++;
    const styles =
      tokens.kind[j] === T.Styles ? text.slice(tokens.start[j], tokens.end[j]).split(',') : [];
    for (const name of names) {
      const list = byName.get(name);
      if (list) list.push(...styles);
      else byName.set(name, [...styles]);
    }
  }
  return [...byName].map(([name, styles]) => ({ name, styles }));
}
