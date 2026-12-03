/**
 * Kanban hover (DESIGN §4.5, D93): `kanban`, `::icon(`, `:::`, `accTitle` and `accDescr` (D742)
 * their one-line doc from the grammar file (`generated/docs.ts`); a `@{ … }` key its doc (`tables.ts`); an item (its id,
 * delimiters or text) whether it is a column or a card, with what its data sets; a class and an
 * assignee their use. Never a preview.
 */
import type { DocumentView, Hover, HoverTarget } from '@mermaid-js/core/parser-kit';
import { kanbanDocs } from '../generated/docs.ts';
import type { KanbanItem, KanbanModel } from '../model.ts';
import type { KanbanItemNode, KanbanStatementNode, KanbanDocument } from '../parser/ast.ts';
import { FIRST_LINE } from '../parser/text.ts';
import { T } from '../parser/tokens.ts';
import { code, KEY_DOCS, span } from './tables.ts';
import { plural, statementOverlapping } from '@mermaid-js/shared/parser/facet';

/** The tokens of an item statement, its data aside. */
const ITEM_TOKENS = new Set<number>([
  T.NodeId,
  T.NodeDStart,
  T.NodeDescr,
  T.NodeDEnd,
  T.StringStart,
  T.StringEnd,
  T.MdStringStart,
  T.MdStringEnd,
]);

/** The length of `accTitle` and of `accDescr`. */
const ACC_KEYWORD = 8;

/** One line: the first, cut at 40 characters. */
function short(text: string): string {
  const line = FIRST_LINE.exec(text.trim())?.[0] ?? '';
  return line.length > 40 || line.length < text.trim().length ? `${line.slice(0, 40)}…` : line;
}

const DATA_FIELDS: readonly [keyof Pick<KanbanItem, 'ticket' | 'assigned' | 'priority'>, string][] =
  [
    ['ticket', 'Ticket'],
    ['assigned', 'Assigned'],
    ['priority', 'Priority'],
  ];

function columnFact(model: KanbanModel, item: KanbanItem): string {
  const cards = model.columns[item.column]?.cards.length ?? 0;
  return `Column ${item.column + 1} · ${plural(cards, 'card')}`;
}

function cardFact(model: KanbanModel, item: KanbanItem): string | undefined {
  const column = model.columns[item.column];
  const owner = column === undefined ? undefined : model.items[column.item];
  return owner ? `In column ${code(short(owner.id))}` : undefined;
}

function itemDataFacts(item: KanbanItem): string[] {
  // A column's ticket, assignee and priority are kept but not drawn (D376).
  const drawn = item.isColumn ? ' (not drawn on a column)' : '';
  const facts: string[] = [];
  for (const [key, label] of DATA_FIELDS) {
    const value = item[key];
    if (value !== undefined) facts.push(`${label}: ${code(short(value))}${drawn}`);
  }
  return facts;
}

function classListFact(classes: readonly string[]): string | undefined {
  if (classes.length === 0) return undefined;
  return `${classes.length === 1 ? 'Class' : 'Classes'}: ${classes.map(code).join(', ')}`;
}

function itemHover(model: KanbanModel, item: KanbanItem): string {
  const id = item.id.trim();
  const what = item.isColumn ? 'column' : 'card';
  const facts: string[] = [];
  if (item.label.trim() !== id) facts.push(`Text: ${code(short(item.label))}`);
  const place = item.isColumn ? columnFact(model, item) : cardFact(model, item);
  if (place) facts.push(place);
  facts.push(...itemDataFacts(item));
  const classes = classListFact(item.classes);
  if (classes) facts.push(classes);
  const title = id === '' ? `**${what}**` : `**${what}** ${code(id)}`;
  return [title, ...facts].join('\n\n');
}

function classHover(name: string, model: KanbanModel): string {
  const n = model.items.filter((x) => x.classes.includes(name)).length;
  return `**class** ${code(name)}\n\nUsed by ${plural(n, 'item')}`;
}

function assigneeHover(name: string, model: KanbanModel): string {
  const on = model.items.filter((x) => x.assigned === name);
  const cards = on.filter((x) => !x.isColumn).length;
  const columns = on.length - cards;
  const more = columns === 0 ? '' : ` and ${plural(columns, 'column')} (not drawn)`;
  return `**assignee** ${code(name)}\n\nAssigned ${plural(cards, 'card')}${more}`;
}

function scanBack(text: string, bound: number, at: number, pattern: RegExp): number {
  let i = at;
  while (i > bound && pattern.test(text.charAt(i - 1))) i--;
  return i;
}

function scanForward(text: string, bound: number, at: number): number {
  let i = at;
  while (i < bound && /[A-Za-z]/.test(text.charAt(i))) i++;
  return i;
}

function isKeyContext(text: string, start: number, end: number, from: number, to: number): boolean {
  if (!/^[\t ]*:/.test(text.slice(to, end))) return false;
  // Where a key goes: after `@{`, a line break or a `,`.
  const blank = scanBack(text, start, from, /[\t ]/);
  const before = text.slice(start, blank);
  return before === '' || /[\n\r,]$/.test(before);
}

/** The `@{ … }` key under `at` in the data token `[start, end)`, with its range. */
function keyAt(text: string, start: number, end: number, at: number) {
  const from = scanBack(text, start, at, /[A-Za-z]/);
  const to = scanForward(text, end, at);
  const key = text.slice(from, to);
  if (KEY_DOCS[key] === undefined || !isKeyContext(text, start, end, from, to)) return undefined;
  return { key, range: span(from, to) };
}

type HoverToken = NonNullable<HoverTarget['token']>;

function symbolHover(symbol: HoverTarget['symbol'], model: KanbanModel): Hover | undefined {
  if (symbol?.kind === 'class') {
    return { range: symbol.range, contents: classHover(symbol.name, model) };
  }
  if (symbol?.kind === 'assignee') {
    return { range: symbol.range, contents: assigneeHover(symbol.name, model) };
  }
  return undefined;
}

function docHover(text: string, token: HoverToken, offset: number): Hover | undefined {
  const docText = kanbanDocs[token.kind];
  if (docText === undefined) return undefined;
  // An acc statement is one token: its keyword is what the doc names, and what the hover is
  // on; its value has none (D742).
  const { start, end } = token.range;
  const to = token.kind === T.AccTitle || token.kind === T.AccDescr ? start + ACC_KEYWORD : end;
  if (offset >= to) return undefined;
  return { range: span(start, to), contents: `**${code(text.slice(start, to))}**\n\n${docText}` };
}

function shapeDataHover(text: string, token: HoverToken, offset: number): Hover | undefined {
  if (token.kind !== T.ShapeData) return undefined;
  const key = keyAt(text, token.range.start, token.range.end, offset);
  if (!key) return undefined;
  return { range: key.range, contents: `**${code(key.key)}**\n\n${KEY_DOCS[key.key]}` };
}

function findColumnItem(model: KanbanModel, node: KanbanItemNode): KanbanItem | undefined {
  const id = node.nodeId ?? node.text;
  return model.items.find((x) => x.isColumn && x.level === node.indent && x.id === id);
}

function findItemForNode(model: KanbanModel, node: KanbanStatementNode): KanbanItem | undefined {
  const direct = model.items.find((x) => x.ast === node.id);
  if (direct || node.type !== 'Item') return direct;
  return findColumnItem(model, node);
}

function itemTokenHover(
  doc: DocumentView<KanbanDocument>,
  model: KanbanModel,
  token: HoverToken,
  offset: number
): Hover | undefined {
  if (!ITEM_TOKENS.has(token.kind)) return undefined;
  const node = statementOverlapping(doc.result.ast.children, offset);
  if (!node) return undefined;
  const item = findItemForNode(model, node);
  return item ? { range: node.range, contents: itemHover(model, item) } : undefined;
}

export function kanbanHover(at: HoverTarget, doc: DocumentView<KanbanDocument>): Hover | undefined {
  const model = doc.result.model as KanbanModel;
  const fromSymbol = symbolHover(at.symbol, model);
  if (fromSymbol) return fromSymbol;
  if (!at.token) return undefined;
  return (
    docHover(doc.text, at.token, at.offset) ??
    shapeDataHover(doc.text, at.token, at.offset) ??
    itemTokenHover(doc, model, at.token, at.offset)
  );
}
