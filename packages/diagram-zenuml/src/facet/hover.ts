/**
 * ZenUML hover (DESIGN §4.5, D93): a participant shows its label, kind/annotator, stereotype,
 * group, starter/declaration status, message counts and mentions; an annotator shows its role;
 * keywords and operators show their one-line doc from `generated/docs.ts`.
 */
import type {
  DocumentView,
  Hover,
  HoverTarget,
  SymbolOccurrence,
} from '@mermaid-js/core/parser-kit';
import {
  covers,
  keywordHover,
  plural,
  symbolHoverOf,
  trimmed,
} from '@mermaid-js/shared/parser/facet';
import { zenumlDocs } from '../generated/docs.ts';
import type { ZenumlModel, ZenumlParticipant, ZenumlStatement } from '../model.ts';
import type { ZenumlDocument } from '../parser/ast.ts';
import { T } from '../parser/tokens.ts';
import { ANNOTATOR_BY_LOWER, code } from './tables.ts';

/** Walk every statement in `list`, descending into nested calls and fragment sections. */
function* allStatements(list: readonly ZenumlStatement[]): Generator<ZenumlStatement> {
  for (const s of list) {
    yield s;
    if (s.kind === 'sync' || s.kind === 'create') {
      yield* allStatements(s.statements);
    } else if (s.kind === 'fragment') {
      for (const sec of s.sections) yield* allStatements(sec.statements);
    }
  }
}

interface ParticipantTally {
  into: number;
  out: number;
  refs: number;
}

function tallyStatement(s: ZenumlStatement, name: string, tally: ParticipantTally): void {
  if (s.kind === 'ref') {
    if (s.participants.includes(name)) tally.refs++;
    return;
  }
  if (s.kind === 'fragment' || s.kind === 'divider') return;
  if (s.to === name) tally.into++;
  if (s.from === name) tally.out++;
}

function participantCounts(
  name: string,
  model: ZenumlModel,
  symbols: readonly SymbolOccurrence[]
): string {
  const tally: ParticipantTally = { into: 0, out: 0, refs: 0 };
  for (const s of allStatements(model.statements)) tallyStatement(s, name, tally);
  const mentions = symbols.filter((s) => s.kind === 'participant' && s.name === name).length;
  const parts = [`Messages: ${tally.into} in, ${tally.out} out`];
  if (tally.refs > 0) parts.push(plural(tally.refs, 'ref'));
  parts.push(plural(mentions, 'mention'));
  return parts.join(' · ');
}

function participantHeading(p: ZenumlParticipant): string {
  if (p.annotator) return `@${p.annotator}`;
  if (p.isStarter) return 'starter';
  return p.kind;
}

function groupFact(groupId: string, model: ZenumlModel): string {
  const group = model.groups.find((g) => g.id === groupId);
  return group?.label ? `Group: ${code(group.label)}` : 'In a group';
}

function participantFacts(p: ZenumlParticipant, model: ZenumlModel): string[] {
  const facts: string[] = [`Label: ${code(p.label)}`, `Kind: ${code(p.kind)}`];
  if (p.stereotype) facts.push(`Stereotype: ${code(`<<${p.stereotype}>>`)}`);
  if (p.groupId) facts.push(groupFact(p.groupId, model));
  if (p.isStarter) facts.push('Starter');
  facts.push(p.explicit ? 'Explicit' : 'Implicit');
  return facts;
}

function participantHover(
  name: string,
  model: ZenumlModel,
  symbols: readonly SymbolOccurrence[]
): string | undefined {
  const p = model.participants.find((x) => x.id === name);
  if (!p) return undefined;
  const heading = participantHeading(p);
  const facts = participantFacts(p, model).join(' · ');
  const counts = participantCounts(name, model, symbols);
  const created = p.createdBy !== undefined ? '\n\nCreated by a `new` message.' : '';
  return `**${heading}** ${code(name)}\n\n${facts}\n\n${counts}${created}`;
}

const ACC_WORDS: Readonly<Partial<Record<number, string>>> = {
  [T.AccTitle]: 'accTitle',
  [T.AccDescr]: 'accDescr',
};

function tokenHover(at: HoverTarget, text: string): Hover | undefined {
  if (!at.token) return undefined;
  const { kind, range: rawRange } = at.token;
  const range = trimmed(text, rawRange);
  if (!covers(at.offset, range)) return undefined;

  if (kind === T.Annotator) {
    const raw = text.slice(range.start, range.end);
    const info = ANNOTATOR_BY_LOWER.get(raw.toLowerCase());
    if (info) return { range, contents: `**${code(raw)}** (${info.detail})\n\n${info.doc}` };
  }

  return keywordHover(text, at.offset, range, ACC_WORDS[kind], zenumlDocs[kind]);
}

export function zenumlHover(at: HoverTarget, doc: DocumentView<ZenumlDocument>): Hover | undefined {
  const model = doc.result.model as ZenumlModel;
  const participant = symbolHoverOf(at, (sym) =>
    sym.kind === 'participant' ? participantHover(sym.name, model, doc.result.symbols) : undefined
  );
  return participant ?? tokenHover(at, doc.text);
}
