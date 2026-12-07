/**
 * The ZenUML facet's completion and hover tables (DESIGN §4.5, D93, D95): keywords,
 * `@Annotator` forms, and message arrows. Keyword docs come from `generated/docs.ts`.
 */
import type { KeywordItem } from '@mermaid-js/shared/parser/facet';
import { T } from '../parser/tokens.ts';

export type { KeywordItem } from '@mermaid-js/shared/parser/facet';
export { code, span, tokenBefore } from '@mermaid-js/shared/parser/facet';

/** ZenUML header keyword, offered at the start of an empty document or before the header. */
export const HEADER_KEYWORD: KeywordItem = { kind: T.Header, label: 'zenuml' };

/** Statement, clause and modifier keywords in the order they are offered. */
export const KEYWORDS: readonly KeywordItem[] = [
  { kind: T.Title, label: 'title', insert: 'title ' },
  { kind: T.AccTitle, label: 'accTitle', insert: 'accTitle: ' },
  { kind: T.AccDescr, label: 'accDescr', insert: 'accDescr: ' },
  { kind: T.Group, label: 'group' },
  { kind: T.If, label: 'if' },
  { kind: T.Else, label: 'else' },
  { kind: T.While, label: 'while' },
  { kind: T.For, label: 'for' },
  { kind: T.ForEach, label: 'forEach' },
  { kind: T.Loop, label: 'loop' },
  { kind: T.Opt, label: 'opt' },
  { kind: T.Par, label: 'par' },
  { kind: T.Try, label: 'try' },
  { kind: T.Catch, label: 'catch' },
  { kind: T.Finally, label: 'finally' },
  { kind: T.Critical, label: 'critical' },
  { kind: T.Section, label: 'section' },
  { kind: T.Section, label: 'frame' },
  { kind: T.Ref, label: 'ref' },
  { kind: T.New, label: 'new' },
  { kind: T.Return, label: 'return' },
  { kind: T.As, label: 'as' },
  { kind: T.Modifier, label: 'const' },
  { kind: T.Modifier, label: 'readonly' },
  { kind: T.Modifier, label: 'static' },
  { kind: T.Modifier, label: 'await' },
];

/** Built-in `@Annotator` completion and hover entry. */
export interface AnnotatorInfo {
  readonly label: string;
  readonly detail: string;
  readonly doc: string;
  /** True for participant-declaration annotators; false for `@return`/`@reply` statements. */
  readonly participant: boolean;
}

/** Standard ZenUML annotators (UML shapes, `@Starter`, reply annotators, cloud icons). */
export const ANNOTATORS: readonly AnnotatorInfo[] = [
  {
    label: '@Actor',
    detail: 'drawn as a stick figure',
    doc: '`@Actor Name`: declares a participant drawn as a UML actor stick figure.',
    participant: true,
  },
  {
    label: '@Database',
    detail: 'drawn as a database cylinder',
    doc: '`@Database Name`: declares a participant drawn as a database cylinder.',
    participant: true,
  },
  {
    label: '@Boundary',
    detail: 'drawn as a boundary symbol',
    doc: '`@Boundary Name`: declares a participant drawn as a UML boundary symbol.',
    participant: true,
  },
  {
    label: '@Control',
    detail: 'drawn as a control symbol',
    doc: '`@Control Name`: declares a participant drawn as a UML control symbol.',
    participant: true,
  },
  {
    label: '@Entity',
    detail: 'drawn as an entity symbol',
    doc: '`@Entity Name`: declares a participant drawn as a UML entity symbol.',
    participant: true,
  },
  {
    label: '@Collections',
    detail: 'drawn as a stack of boxes',
    doc: '`@Collections Name`: declares a participant drawn as a collection stack.',
    participant: true,
  },
  {
    label: '@Queue',
    detail: 'drawn as a queue',
    doc: '`@Queue Name`: declares a participant drawn as a message queue.',
    participant: true,
  },
  {
    label: '@Starter',
    detail: 'marks the diagram starter',
    doc: '`@Starter(Name)` or `@Starter Name`: designates the participant that initiates top-level calls.',
    participant: true,
  },
  {
    label: '@Cloud',
    detail: 'drawn as a cloud symbol',
    doc: '`@Cloud Name`: declares a participant drawn with a cloud icon.',
    participant: true,
  },
  {
    label: '@return',
    detail: 'explicit dashed reply arrow',
    doc: '`@return A->B: msg`: sends an explicit dashed reply message from `A` to `B`.',
    participant: false,
  },
  {
    label: '@reply',
    detail: 'explicit dashed reply arrow',
    doc: '`@reply A->B: msg`: alias for `@return` to send an explicit dashed reply message.',
    participant: false,
  },
  {
    label: '@EC2',
    detail: 'AWS EC2 participant',
    doc: '`@EC2 Name`: declares a participant annotated as an AWS EC2 service.',
    participant: true,
  },
  {
    label: '@Lambda',
    detail: 'AWS Lambda participant',
    doc: '`@Lambda Name`: declares a participant annotated as an AWS Lambda function.',
    participant: true,
  },
  {
    label: '@ECS',
    detail: 'AWS ECS participant',
    doc: '`@ECS Name`: declares a participant annotated as an AWS ECS service.',
    participant: true,
  },
  {
    label: '@IAM',
    detail: 'AWS IAM participant',
    doc: '`@IAM Name`: declares a participant annotated as an AWS IAM service.',
    participant: true,
  },
  {
    label: '@RDS',
    detail: 'AWS RDS participant',
    doc: '`@RDS Name`: declares a participant annotated as an AWS RDS database.',
    participant: true,
  },
];

/** Lowercased `@annotator` lookup for hover. */
export const ANNOTATOR_BY_LOWER: ReadonlyMap<string, AnnotatorInfo> = new Map(
  ANNOTATORS.map((a) => [a.label.toLowerCase(), a])
);

/** Message arrows offered after a bare sender participant. */
export const ARROWS: readonly {
  readonly token: number;
  readonly text: string;
  readonly detail: string;
}[] = [
  { token: T.Arrow, text: '->', detail: 'async message or explicit sender' },
  { token: T.ReturnArrow, text: '-->', detail: 'explicit dashed return arrow' },
];
