/**
 * The ER facet's completion and hover tables (DESIGN §4.5, D95): what each expected token kind
 * is offered as, and what cardinalities, lines and keys mean. Keyword docs are not here: they
 * come from the grammar file (`generated/docs.ts`).
 */
import type { ErCardinality } from '../parser/model.ts';
import { T } from '../parser/tokens.ts';
import { accDirectionKeywords, type KeywordItem } from '@mermaid-js/shared/parser/facet';
export type { KeywordItem } from '@mermaid-js/shared/parser/facet';
export { plural } from '@mermaid-js/shared/parser/facet';
export { span } from '@mermaid-js/shared/parser/facet';
export { code } from '@mermaid-js/shared/parser/facet';
/** Directions and what they mean. */
export { DIRECTION_DOCS as DIRECTIONS } from '@mermaid-js/shared/parser/facet';
/** The cardinality and the direction each token kind means, as the parser reads them. */
export {
  CARDINALITIES as CARDINALITY_KINDS,
  DIRECTION_OF as DIRECTION_KINDS,
} from '../parser/parser.ts';

/** Statement keywords, in the order they are offered. */
export const KEYWORDS: readonly KeywordItem[] = [
  { kind: T.ErDiagram, label: 'erDiagram' },
  { kind: T.Subgraph, label: 'subgraph' },
  { kind: T.End, label: 'end' },
  { kind: T.Style, label: 'style' },
  { kind: T.ClassDef, label: 'classDef' },
  { kind: T.Class, label: 'class' },
  ...accDirectionKeywords(T),
];

/** What each cardinality allows, as hover and completion details say it. */
export const CARDINALITY_MEANING: Readonly<Record<ErCardinality, string>> = {
  zeroOrOne: 'zero or one',
  zeroOrMore: 'zero or more',
  oneOrMore: 'one or more',
  onlyOne: 'exactly one',
  mdParent: 'the parent of a parent–child relationship',
};

/** Cardinality symbols written before the line (`A |o--`), as the lexer reads them. */
export const LEFT_ENDS: readonly (readonly [symbol: string, card: ErCardinality])[] = [
  ['||', 'onlyOne'],
  ['|o', 'zeroOrOne'],
  ['}|', 'oneOrMore'],
  ['}o', 'zeroOrMore'],
];

/** Cardinality symbols written after the line (`--o{ B`). */
export const RIGHT_ENDS: readonly (readonly [symbol: string, card: ErCardinality])[] = [
  ['||', 'onlyOne'],
  ['o|', 'zeroOrOne'],
  ['|{', 'oneOrMore'],
  ['o{', 'zeroOrMore'],
];

/** Lines between the two cardinalities. */
export const LINES: readonly (readonly [line: string, identifying: boolean])[] = [
  ['--', true],
  ['..', false],
];

export const describeLine = (identifying: boolean): string =>
  identifying ? 'identifying (solid line)' : 'non-identifying (dashed line)';

/** Attribute keys and what they mean. */
export const KEYS: readonly (readonly [key: string, meaning: string])[] = [
  ['PK', 'primary key'],
  ['FK', 'foreign key'],
  ['UK', 'unique key'],
];
