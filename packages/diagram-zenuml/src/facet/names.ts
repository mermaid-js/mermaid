/**
 * ZenUML participant name rules (D92): which names read back as unquoted participant ids, and
 * how a rename or completion quotes names that need double quotes (`"Service A"`, keywords,
 * punctuation). Both the language facet (`isValidId` / `quoteId`) and completion share this.
 */
import { probeText, readsBackAt, shapeReason } from '@mermaid-js/shared/parser/facet';
import { parseZenuml } from '../parser/index.ts';

const HEADER = 'zenuml\n';

/**
 * Every syntactic position where a ZenUML participant name can stand (`@` stands for it):
 * declaration, aliased declaration, async sender/receiver, sync target, `new` target and `ref`.
 * A name is an unquoted participant id only when all of them read it back as that participant.
 */
const PARTICIPANT_LINES = [
  '@',
  '@ as X',
  '@->Z: hi',
  'Z->@: hi',
  '@.call()',
  'new @()',
  'ref(@, Z) label',
];

/** Number of lines in {@link PARTICIPANT_LINES} that also mention `Z`. */
const ZS = PARTICIPANT_LINES.filter((l) => l.includes('Z')).length;

function readsBackBare(name: string): boolean {
  const { text, spots } = probeText(HEADER, PARTICIPANT_LINES, name);
  return readsBackAt(parseZenuml(text), spots, name, 'participant', ZS);
}

/** Why `name` cannot be an unquoted ZenUML participant id, or `undefined` if it can. */
export function participantReason(name: string): string | undefined {
  return (
    shapeReason(name, 'An id', 'none') ??
    (readsBackBare(name) ? undefined : `'${name}' is not an unquoted participant id.`)
  );
}

/**
 * `name` wrapped in double quotes when it reads back as that participant in every ZenUML
 * position, or `undefined` when double quotes cannot hold `name` verbatim (empty/blank, quotes,
 * backslashes or line breaks).
 */
export function quoteParticipant(name: string): string | undefined {
  if (name.trim() === '' || /["\\\r\n]/.test(name)) return undefined;
  const quoted = `"${name}"`;
  const { text, spots } = probeText(HEADER, PARTICIPANT_LINES, quoted);
  const result = parseZenuml(text);
  if (result.diagnostics.some((d) => d.severity === 'error')) return undefined;
  const mine = result.symbols.filter((s) => s.kind === 'participant');
  if (mine.length !== spots.length + ZS) return undefined;
  const ok = spots.every((at) => {
    const hits = mine.filter((s) => s.range.start === at);
    return hits.length === 1 && hits[0]!.name === name && hits[0]!.range.end === at + quoted.length;
  });
  return ok ? quoted : undefined;
}

/** How `name` is written in source when inserted by completion (bare if valid, else quoted). */
export function writtenParticipantName(name: string): string {
  if (participantReason(name) === undefined) return name;
  const quoted = quoteParticipant(name);
  if (quoted !== undefined) return quoted;
  return `"${name.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}
