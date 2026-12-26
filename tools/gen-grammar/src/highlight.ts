/**
 * Syntax highlighters generated from a grammar's lexer modes (DESIGN §4.4, R-LANG-2
 * artefacts): a TextMate grammar (VS Code), a Monarch tokenizer (Monaco) and a Lezer grammar
 * with its mode tokenizer (CodeMirror). Each mode becomes a highlighter state; `push` rules
 * open one, `pop` rules close it, and the `@trivia` rules apply everywhere. Highlighters are
 * line-based and work on the source as written, so they approximate the lexer at the edges
 * (a line break that closes a mode closes it at the end of the line).
 */
import type { Grammar, LexRule } from './ebnf.ts';
import { LEZER_TOKENIZER_BODY } from './lezer-tokenizer.ts';

export interface HighlightNames {
  /** Language id, e.g. `mermaid-flowchart`. */
  id: string;
  /** File extensions without dots, e.g. `['mmd']`. */
  extensions: string[];
}

const TEXTMATE_SCOPES: Record<string, string> = {
  keyword: 'keyword.control',
  string: 'string.quoted',
  operator: 'keyword.operator',
  number: 'constant.numeric',
  comment: 'comment.line',
  punctuation: 'punctuation.definition',
  variable: 'variable.other',
  constant: 'constant.language',
  meta: 'meta.embedded',
  function: 'entity.name.function',
};
const MONARCH_TOKENS: Record<string, string> = {
  keyword: 'keyword',
  string: 'string',
  operator: 'operator',
  number: 'number',
  comment: 'comment',
  punctuation: 'delimiter',
  variable: 'variable',
  constant: 'constant',
  meta: 'annotation',
  function: 'function',
};
/** Lezer token names per scope (`Other` for text without a scope). */
const LEZER_TOKENS: Record<string, [name: string, tag: string]> = {
  keyword: ['Keyword', 't.keyword'],
  string: ['String', 't.string'],
  operator: ['Operator', 't.operator'],
  number: ['Number', 't.number'],
  comment: ['Comment', 't.lineComment'],
  punctuation: ['Punctuation', 't.punctuation'],
  variable: ['Variable', 't.variableName'],
  constant: ['Constant', 't.constant(t.name)'],
  meta: ['Meta', 't.meta'],
  function: ['Function', 't.function(t.variableName)'],
};

/**
 * The highlight category of a `:scope` (D94): the Lezer token name, `Other` for none. The
 * kind → category table and all three highlighters derive from it.
 */
export function categoryOf(scope = ''): string {
  return (LEZER_TOKENS[scope] ?? ['Other'])[0];
}

const has = (r: LexRule, op: string) => r.actions.some((a) => a.op === op);
const pushTarget = (r: LexRule) =>
  r.actions.find((a) => a.op === 'push' || a.op === 'push-once')?.mode;

/**
 * A grammar whose header keyword is only the first one (`later-as`, see `ebnf.ts`): its
 * highlighters keep the header seen in a mode of their own, `INITIAL~`, which the header's
 * direction mode switches to, and which never ends. There a `push-once` rule is an ordinary
 * rule: with `later-as(NAME)` it is coloured as NAME, as the lexer emits it. Other grammars
 * read every `push-once` rule as a push, as before.
 */
const SEEN = 'INITIAL~';
const hasLater = (g: Grammar) => g.lexRules.some((r) => has(r, 'later-as'));
/** The modes the header's `push-once` rules enter: they end by switching to {@link SEEN}. */
const headerModes = (g: Grammar) =>
  hasLater(g)
    ? new Set(g.lexRules.flatMap((r) => (has(r, 'push-once') ? [pushTarget(r)!] : [])))
    : new Set<string>();
/** `r` as read once the header has been seen: no push, and `later-as`'s token's scope. */
function seenView(g: Grammar, r: LexRule): LexRule {
  if (!has(r, 'push-once')) return r;
  const token = r.actions.find((a) => a.op === 'later-as')?.mode;
  const scope = token ? g.lexRules.find((x) => x.name === token && x.scope)?.scope : r.scope;
  return {
    ...r,
    scope,
    actions: r.actions.filter((a) => a.op !== 'push-once' && a.op !== 'later-as'),
  };
}
const matchesEmpty = (pattern: string) => new RegExp(`^(?:${pattern})$`).test('');

/**
 * The pattern a highlighter uses for a rule that changes no mode. TextMate and Monarch cannot
 * take a rule that matches empty text (it makes no progress): `atom*` becomes `atom+`, which
 * matches the same non-empty text (an atom: one character, escape or class, or a `(?:…)`
 * group with no group inside that cannot match empty); any other pattern that can match
 * empty is left out.
 */
function progressPattern(r: LexRule): string | undefined {
  const pattern = lineBased(r.pattern);
  if (!matchesEmpty(pattern)) return pattern;
  const star =
    /^(?:\\.|\[(?:\\.|[^\]\\])*\]|[^\\[\](){}|*+?]|\(\?:(?:\\.|\[(?:\\.|[^\]\\])*\]|[^\\[\]()])*\))\*$/;
  // `atom+` makes progress only if the atom cannot match empty (a group may: `(?:a?)`).
  const atom = pattern.slice(0, -1);
  return star.test(pattern) && !matchesEmpty(atom) ? `${atom}+` : undefined;
}
const scopeOf = (r: LexRule) => r.scope;

/** What a rule whose text may run over line breaks, `begin[\s\S]*?end`, is made of. */
const ANY_LAZY = '[\\s\\S]*?';
/**
 * A rule that may span lines (a multi-line directive): TextMate and Monarch read lines one at
 * a time, so they read it as a scope from `begin` to the first `end`. Lezer runs the pattern.
 */
function spanOf(r: LexRule): { begin: string; end: string } | undefined {
  const i = r.pattern.indexOf(ANY_LAZY);
  if (i <= 0 || pushTarget(r) !== undefined || has(r, 'pop')) return undefined;
  const begin = r.pattern.slice(0, i);
  if (matchesEmpty(begin)) return undefined;
  return { begin, end: r.pattern.slice(i + ANY_LAZY.length) };
}

/**
 * `(?:[^"\n]|\n(?!…))*`, or with `+`: the characters of a negated class, and a line break not
 * followed by something. Group 1 is the class without its `\n`, group 2 the quantifier.
 */
const LINE_BREAK_UNLESS = /^\(\?:(\[\^(?:\\.|[^\]\\])*?)\\n\]\|\\n\(\?!.*\)\)([*+])$/s;

/**
 * A pattern as a line-based highlighter (TextMate, Monarch) runs it: one that starts with a
 * line break and blanks (`\n\s*end note`) cannot match there, as the line break ends the line
 * before; it matches at the start of the next line instead (`^\s*end note`). Text up to such
 * a line break is read a line at a time.
 */
function lineBased(pattern: string): string {
  // Text up to a line break before something (`[\s\S]*?(?=\n\s*end note)`): whole lines.
  if (pattern.startsWith(`${ANY_LAZY}(?=\\n`)) return '.+';
  // Text that goes on over a line break unless something follows it (`(?:[^"\n]|\n(?!end))*`):
  // a line never holds the break, so it is the class without it (`[^"]*`).
  const unlessFollowed = LINE_BREAK_UNLESS.exec(pattern);
  if (unlessFollowed) return `${unlessFollowed[1]}]${unlessFollowed[2]}`;
  const lead = '\\n\\s*';
  return pattern.startsWith(lead) && pattern.length > lead.length
    ? `^\\s*${pattern.slice(lead.length)}`
    : pattern;
}

/** Rules in effect in `mode`, trivia first, in priority order. */
function rulesIn(g: Grammar, mode: string): LexRule[] {
  return [
    ...g.triviaRules,
    ...g.lexRules.filter((r) => r.modes.includes('*') || r.modes.includes(mode)),
  ];
}

/**
 * A JavaScript pattern as an Oniguruma one for TextMate: capturing groups made non-capturing
 * (TextMate numbers captures) and `[` inside a class escaped (Oniguruma nests classes).
 */
export function nonCapturing(pattern: string): string {
  let out = '';
  let cls = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') {
      out += c + (pattern[i + 1] ?? '');
      i++;
      continue;
    }
    if (c === '[' && cls) {
      out += '\\[';
      continue;
    }
    if (c === '[') {
      cls = true;
      out += c;
      continue;
    }
    if (c === ']') cls = false;
    if (c === '(' && !cls && pattern[i + 1] !== '?') {
      out += '(?:';
      continue;
    }
    out += c;
  }
  return out;
}

// ---- TextMate --------------------------------------------------------------------------

/** A pattern as TextMate runs it, and a rule's TextMate scope name. */
interface TextMateText {
  tm: (pattern: string) => string;
  scope: (r: LexRule) => string | undefined;
}

const isEnd = (mode: string, r: LexRule) => mode !== 'INITIAL' && has(r, 'pop');
const endsIn = (g: Grammar, mode: string) => rulesIn(g, mode).filter((e) => isEnd(mode, e));
/** Rules that pop `mode` and push another (Monarch's switchTo), in priority order. */
const switchesIn = (g: Grammar, mode: string) =>
  endsIn(g, mode).filter((e) => pushTarget(e) !== undefined);
/** Rules that pop `mode` and push none, in priority order. */
const popsIn = (g: Grammar, mode: string) =>
  endsIn(g, mode).filter((e) => pushTarget(e) === undefined);

/**
 * The pops that end a chain holding `mode`: its own, and those of the modes its
 * pop-then-push rules reach (`mode` too, if a cycle of them does), once each. Where the
 * chain's last scope ends, one of them follows.
 */
function terminalsIn(g: Grammar, mode: string) {
  const deeper = new Set<LexRule>();
  const seen = new Set<string>();
  const visit = (m: string): void => {
    for (const next of switchesIn(g, m).map((e) => pushTarget(e)!)) {
      if (seen.has(next)) continue;
      seen.add(next);
      for (const e of popsIn(g, next)) deeper.add(e);
      visit(next);
    }
  };
  visit(mode);
  return { own: popsIn(g, mode), deeper: [...deeper] };
}

/**
 * The end of a chain holding `mode`. The outermost chain (`take`) takes the text of a pop
 * of a mode its switches reached (with its scope), where such a scope ended before it;
 * `mode`'s own pops end its phase, and the chain ends after it (`(?!\G)`). A chain inside
 * a switch ends before either, for the outermost to take. A pop that matches only empty
 * text is tried last, as it takes nothing; a pop of a reached mode never ends the chain
 * where it opened (`\G`), where the lexer is still in `mode`.
 */
function chainEnd(g: Grammar, { tm, scope }: TextMateText, mode: string, take: boolean) {
  const { own, deeper } = terminalsIn(g, mode);
  const onlyEmpty = (r: LexRule) => r.pattern.replaceAll('(?:)', '') === '';
  const reached = [...deeper.filter((r) => !onlyEmpty(r)), ...deeper.filter(onlyEmpty)];
  if (!take) {
    const end = [
      ...own.map((e) => `(?=${tm(e.pattern)})`),
      ...reached.map((e) => `(?!\\G)(?=${tm(e.pattern)})`),
    ];
    return { end: end.join('|') || '(?!\\G)', endCaptures: {} };
  }
  const endCaptures: Record<string, object> = {};
  const end = reached.map((e, i) => {
    const s = scope(e);
    if (s) endCaptures[String(i + 1)] = { name: s };
    return `(?!\\G)(${tm(e.pattern)})`;
  });
  return { end: [...end, '(?!\\G)'].join('|'), endCaptures };
}

/**
 * Where the switch `e` of `mode` may open in a chain: where the chain's begin or its phase
 * ended, so not before a pop of `mode` the lexer tries first, nor (after `\G`) before a
 * pop of a mode the chain reached, where a switch's scope ended and the chain ends (#1356).
 * A pop that matches empty text follows everywhere, so it is no sign of either.
 */
function opensAt(g: Grammar, tm: (p: string) => string, e: LexRule, mode: string) {
  const { own, deeper } = terminalsIn(g, mode);
  const first = own.filter((r) => r.index < e.index).map((r) => tm(r.pattern));
  const after = deeper.filter((r) => !matchesEmpty(lineBased(r.pattern))).map((r) => tm(r.pattern));
  return (
    (first.length > 0 ? `(?!${first.join('|')})` : '') +
    (after.length > 0 ? `(?:\\G|(?!${after.join('|')}))` : '')
  );
}

/**
 * The header of a grammar with a `later-as` rule, for TextMate: the keyword opens a scope that
 * never ends (`(?!)`), so the rest of the text is read in {@link SEEN}. Inside it, a scope for
 * the header's mode opens where the keyword ends (`\\G`) and ends as the mode does.
 */
function headerRegion(
  begin: string,
  name: string | undefined,
  mode: string,
  { end, endCaptures }: { end: string; endCaptures: Record<string, object> }
): object {
  const phase: Record<string, unknown> = {
    begin: '\\G',
    end,
    patterns: [{ include: `#mode-${mode}` }],
  };
  if (Object.keys(endCaptures).length > 0) phase.endCaptures = endCaptures;
  const rule: Record<string, unknown> = {
    begin,
    end: '(?!)',
    patterns: [phase, { include: `#mode-${SEEN}` }],
  };
  if (name) rule.beginCaptures = { '0': { name } };
  return rule;
}

/** `rule` with the scope `name`, if there is one. */
const named = (rule: object, name: string | undefined): object => (name ? { ...rule, name } : rule);

export function textMate(g: Grammar, names: HighlightNames): object {
  const suffix = `.${names.id}`;
  // Oniguruma's `(?i)` makes the rest of the (group of the) pattern ignore case.
  const tm = (p: string) => {
    const pattern = nonCapturing(lineBased(p));
    return g.ignoreCase ? `(?i)${pattern}` : pattern;
  };
  const scope = (r: LexRule) => {
    const s = scopeOf(r);
    return s ? (TEXTMATE_SCOPES[s] ?? s) + suffix : undefined;
  };
  const repository: Record<string, object> = {};
  /**
   * The end of a scope holding `mode`, its alternatives in priority order: a plain pop takes
   * its text (and scope), a pop-then-push ends the scope before its text; with `ahead`, every
   * end does (the scope is in a chain, which takes the text). TextMate tries the end before
   * the mode's other rules at a position; `byPriority` makes an end give way where a rule the
   * lexer tries before it matches, as the lexer does.
   */
  const endOf = (mode: string, byPriority = false, ahead = false) => {
    const endCaptures: Record<string, object> = {};
    let group = 0;
    const before: string[] = [];
    const end: string[] = [];
    const switches: string[] = [];
    for (const e of rulesIn(g, mode)) {
      if (!isEnd(mode, e)) {
        const pattern =
          spanOf(e)?.begin ?? (pushTarget(e) === undefined ? progressPattern(e) : e.pattern);
        if (byPriority && pattern !== undefined) before.push(tm(pattern));
        continue;
      }
      const guard = before.length > 0 ? `(?!${before.join('|')})` : '';
      if (ahead || pushTarget(e) !== undefined) {
        end.push(`${guard}(?=${tm(e.pattern)})`);
        if (pushTarget(e) !== undefined) switches.push(end.at(-1)!);
        continue;
      }
      group++;
      const s = scope(e);
      if (s) endCaptures[String(group)] = { name: s };
      end.push(`${guard}(${tm(e.pattern)})`);
    }
    return { end: end.join('|') || '(?!)', endCaptures, switches };
  };
  /** A scope that opens at `r` and holds `mode` up to one of its ends. */
  const scoped = (r: LexRule, mode: string) => {
    const { end, endCaptures } = endOf(mode);
    const name = scope(r);
    const rule: Record<string, unknown> = {
      begin: tm(r.pattern),
      end,
      patterns: [{ include: `#mode-${mode}` }],
    };
    if (name) rule.beginCaptures = { '0': { name } };
    if (Object.keys(endCaptures).length > 0) rule.endCaptures = endCaptures;
    return rule;
  };
  /**
   * A rule that pushes `mode` when `mode` has pop-then-push rules (Monarch's switchTo).
   * TextMate pops a scope only back to its parent, so the rule opens a chain scope. Its phase
   * opens at once (`\G`, where the chain's begin ended; not where an end matches, as TextMate
   * stops a line at a scope that opens and ends without progress) and holds `mode` until one
   * of its ends, which keep the lexer's priority among the mode's rules. A pop-then-push ends
   * it before the rule's text, where the chain opens that rule's own scope for the next mode
   * (a chain again if that mode switches too). That scope ends before the next mode's pops,
   * and the outermost chain takes their text as its end (`take`; a chain inside a switch
   * ends before it too), so the chain ends where the lexer leaves the modes: a scope cannot
   * end right after one inside it ended. The outermost chain's phase takes `mode`'s own pops,
   * and the chain ends after it (`(?!\G)`). A switch whose scope ended is not opened again
   * ({@link opensAt}).
   */
  const chain = (begin: string, name: string | undefined, mode: string, take = true) => {
    // The outermost chain's phase takes `mode`'s own pops; one inside a switch ends before them.
    const phase = take ? `phase-${mode}` : `phase-${mode}-ahead`;
    if (!(phase in repository)) {
      const { end, endCaptures, switches } = endOf(mode, true, !take);
      const opens = take ? switches.join('|') : end;
      const rule: Record<string, unknown> = {
        begin: `\\G(?!${opens})`,
        end,
        patterns: [{ include: `#mode-${mode}` }],
      };
      if (Object.keys(endCaptures).length > 0) rule.endCaptures = endCaptures;
      repository[phase] = rule;
    }
    const { end, endCaptures } = chainEnd(g, { tm, scope }, mode, take);
    const switches = switchesIn(g, mode);
    // Where a switch opens depends on `mode` ({@link opensAt}), so its scope is `mode`'s.
    const keyOf = (e: LexRule) => `switch-${mode}-${e.index}`;
    for (const e of switches) {
      const key = keyOf(e);
      if (key in repository) continue;
      repository[key] = {}; // a cycle of switches includes it before it is built
      const next = pushTarget(e)!;
      const at = `${opensAt(g, tm, e, mode)}${tm(e.pattern)}`;
      const label = scope(e);
      const rule: Record<string, unknown> = {
        begin: at,
        end: endOf(next, true, true).end,
        patterns: [{ include: `#mode-${next}` }],
      };
      if (label) rule.beginCaptures = { '0': { name: label } };
      repository[key] = switchesIn(g, next).length > 0 ? chain(at, label, next, false) : rule;
    }
    const rule: Record<string, unknown> = {
      begin,
      end,
      applyEndPatternLast: 1,
      patterns: [{ include: `#${phase}` }, ...switches.map((e) => ({ include: `#${keyOf(e)}` }))],
    };
    if (name) rule.beginCaptures = { '0': { name } };
    if (Object.keys(endCaptures).length > 0) rule.endCaptures = endCaptures;
    return rule;
  };
  // Each rule is defined once in the repository; modes include the rules they use.
  const ruleKey = (r: LexRule) => `${g.triviaRules.includes(r) ? 'trivia' : 'rule'}-${r.index}`;
  const header = headerModes(g);
  /** The repository entry of rule `r`, or none for a rule that matches only empty text. */
  const build = (r: LexRule): object | undefined => {
    const target = pushTarget(r);
    const name = scope(r);
    const span = spanOf(r);
    if (target !== undefined && has(r, 'push-once') && header.has(target)) {
      return headerRegion(tm(r.pattern), name, target, endOf(target));
    }
    if (span) return named({ begin: tm(span.begin), end: tm(span.end) }, name);
    if (target === undefined) {
      const pattern = progressPattern(r);
      return pattern === undefined ? undefined : named({ match: tm(pattern) }, name);
    }
    return switchesIn(g, target).length > 0
      ? chain(tm(r.pattern), name, target)
      : scoped(r, target);
  };
  const define = (orig: LexRule, seen = false): string | undefined => {
    const key = seen ? `seen-${ruleKey(orig)}` : ruleKey(orig);
    if (key in repository) return key;
    const rule = build(seen ? seenView(g, orig) : orig);
    if (rule === undefined) return undefined;
    repository[key] = rule;
    return key;
  };
  for (const mode of ['INITIAL', ...g.modes]) {
    const patterns: object[] = [];
    for (const r of rulesIn(g, mode)) {
      if (isEnd(mode, r)) continue;
      const key = define(r);
      if (key) patterns.push({ include: `#${key}` });
    }
    repository[`mode-${mode}`] = { patterns };
  }
  if (header.size > 0) {
    const patterns: object[] = [];
    for (const r of rulesIn(g, 'INITIAL')) {
      const key = define(r, true);
      if (key) patterns.push({ include: `#${key}` });
    }
    repository[`mode-${SEEN}`] = { patterns };
  }
  Object.assign(repository, textMateFrontMatter(suffix));
  return {
    $schema: 'https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json',
    name: names.id,
    scopeName: `source${suffix}`,
    fileTypes: names.extensions,
    patterns: [{ include: '#front-matter-start' }, { include: '#mode-INITIAL' }],
    repository,
  };
}

/** A YAML key up to its `:` (a list item's `- ` included), as front matter colours it. */
const YAML_KEY = '[^\\S\\n]*(?:- )?[^\\s#:\'"-][^:#\\n]*(?=:(?:\\s|$))';

/**
 * Front matter as Monarch reads it (`MONARCH_FRONT_MATTER`): a `---` fence on the first
 * non-blank line, at any indent, up to the next `---` line. `front-matter-start` opens at the
 * start of the text when the first line is blank or a fence, passes blank lines and ends before
 * any other text. An opening fence inside it starts `front-matter`, which passes blank lines and
 * opens `front-matter-yaml` (fences meta, YAML keys variables, `#` comments comments) on the
 * first non-blank line, taking a fence there as the YAML's document marker (D894, D940); the
 * closing fence starts `front-matter-body`, which holds the diagram to the end of the text, so a
 * later `---` line opens nothing. Neither ends (`(?!)` never matches): an unclosed block runs to
 * the end of the text, as in Monarch.
 */
function textMateFrontMatter(suffix: string): Record<string, object> {
  const fence = '^[^\\S\\n]*---[^\\S\\n]*$';
  const meta = { '0': { name: `${TEXTMATE_SCOPES.meta}${suffix}` } };
  return {
    'front-matter-start': {
      begin: '\\A(?=[^\\S\\n]*(?:---[^\\S\\n]*)?$)',
      end: '(?=\\S)',
      // The opening fence wins over the end at the same position.
      applyEndPatternLast: 1,
      patterns: [{ include: '#front-matter' }],
    },
    'front-matter': {
      // Passes blank lines after the opening fence; `front-matter-yaml` opens on the first
      // non-blank line.
      begin: `(${fence})\\n?`,
      beginCaptures: { '1': meta['0'] },
      end: '(?!)',
      patterns: [{ include: '#front-matter-yaml' }],
    },
    'front-matter-yaml': {
      // Opens on the first non-blank line after the opening fence (ASCII space/tab only,
      // matching core's D940/#8986 YAML-blank rule). A fence there is the YAML's document marker
      // and closes nothing (D894, D940): the begin takes it (and its line break). Any other
      // non-blank line enters without consuming it. Both alternatives require text on the line,
      // so this never fires at the end of the opening fence's line.
      begin: `^(?:(${fence.slice(1)})\\n?|(?=[ \\t\\r]*[^ \\t\\r\\n]))`,
      beginCaptures: { '1': meta['0'] },
      end: '(?!)',
      patterns: [
        { include: '#front-matter-body' },
        { match: '#.*', name: `${TEXTMATE_SCOPES.comment}${suffix}` },
        {
          match: `^${YAML_KEY}`,
          name: `${TEXTMATE_SCOPES.variable}${suffix}`,
        },
      ],
    },
    'front-matter-body': {
      begin: fence,
      beginCaptures: meta,
      end: '(?!)',
      patterns: [{ include: '#mode-INITIAL' }],
    },
  };
}

// ---- Monarch ---------------------------------------------------------------------------

/** The Monarch state of a mode: the header's seen mode is `root.seen`. */
const MONARCH_STATES: Record<string, string> = { INITIAL: 'root', [SEEN]: 'root.seen' };
const monarchState = (m: string) => MONARCH_STATES[m] ?? m;

/** The action of a Monarch rule that changes the mode stack, if `r` does. */
function monarchAction(r: LexRule, pop: boolean, headerEnd: boolean): Record<string, string> {
  const target = pushTarget(r);
  const action: Record<string, string> = {};
  if (pop && target !== undefined) action.switchTo = `@${monarchState(target)}`;
  else if (pop && headerEnd) action.switchTo = `@${monarchState(SEEN)}`;
  else if (pop) action.next = '@pop';
  else if (target !== undefined) action.next = `@${monarchState(target)}`;
  return action;
}

/** A multi-line rule: it opens a state of its own, up to the first `span.end`. */
function monarchSpan(
  r: LexRule,
  span: { begin: string; end: string },
  token: string,
  g: Grammar,
  tokenizer: Record<string, unknown[]>
): unknown[] {
  const inside = `span${g.triviaRules.includes(r) ? 'Trivia' : 'Rule'}${r.index}`;
  tokenizer[inside] = [
    [span.end, { token, next: '@pop' }],
    [`(?:(?!${span.end})[\\s\\S])+`, { token }],
  ];
  return [span.begin, { token, next: `@${inside}` }];
}

/** The rule of Monarch's state for `r`, if it has one: `r` as read in `mode`. */
function monarchRule(
  g: Grammar,
  mode: string,
  r: LexRule,
  tokenizer: Record<string, unknown[]>
): unknown[] | undefined {
  const pop = mode !== 'INITIAL' && mode !== SEEN && has(r, 'pop');
  const token = MONARCH_TOKENS[scopeOf(r) ?? ''] ?? '';
  const span = spanOf(r);
  if (span) return monarchSpan(r, span, token, g, tokenizer);
  const pattern = pushTarget(r) === undefined && !pop ? progressPattern(r) : r.pattern;
  if (pattern === undefined) return undefined;
  return [lineBased(pattern), { token, ...monarchAction(r, pop, headerModes(g).has(mode)) }];
}

/** The rules of one Monarch state; the states of multi-line rules go to `tokenizer`. */
function monarchRules(g: Grammar, mode: string, tokenizer: Record<string, unknown[]>): unknown[] {
  const seen = mode === SEEN;
  return rulesIn(g, seen ? 'INITIAL' : mode)
    .map((rule) => monarchRule(g, mode, seen ? seenView(g, rule) : rule, tokenizer))
    .filter((rule) => rule !== undefined);
}

export function monarch(g: Grammar, names: HighlightNames): object {
  const tokenizer: Record<string, unknown[]> = {};
  const seen = headerModes(g).size > 0 ? [SEEN] : [];
  for (const mode of [...seen, 'INITIAL', ...g.modes]) {
    tokenizer[monarchState(mode)] = monarchRules(g, mode, tokenizer);
  }
  Object.assign(tokenizer, MONARCH_FRONT_MATTER);
  // `includeLF`: each line is read with its line break, so a rule that ends a mode at a line
  // break matches it as in v12. (Monaco runs no rule at the end of a line, so a `$` rule never
  // fires there.)
  return {
    tokenPostfix: `.${names.id}`,
    defaultToken: '',
    ...(g.ignoreCase ? { ignoreCase: true } : {}),
    includeLF: true,
    start: 'frontMatterStart',
    tokenizer,
  };
}

/**
 * Front matter, as core's preprocess finds it: a `---` fence on the first non-blank line, at
 * any indent, up to the next `---` line. The tokenizer starts in `frontMatterStart`, which
 * passes blank lines, reads an opening fence, or moves to `root` without reading anything.
 * Inside, fences are meta, YAML keys variables and `#` comments comments, so no YAML quote or
 * bracket opens a diagram mode. Limits (Monarch keeps no indent and cannot look ahead): a
 * closing fence at another indent than the opening one also closes, and an unclosed block
 * runs to the end of the text, as it does while being typed.
 */
const FENCE = '^[^\\S\\n]*---[^\\S\\n]*(?:\\n|$)';
const MONARCH_FRONT_MATTER = {
  frontMatterStart: [
    [FENCE, { token: 'annotation', switchTo: '@frontMatterFirst' }],
    // A blank line (Monaco evaluates the rules once on an empty line too).
    ['[^\\S\\n]*(?:\\n|$)', { token: '' }],
    ['', { token: '', switchTo: '@root' }],
  ],
  // After the opening fence: ASCII-blank lines stay here; a fence on the first non-blank line is
  // the YAML's document marker and closes nothing (D894, D940).
  frontMatterFirst: [
    [FENCE, { token: 'annotation', switchTo: '@frontMatter' }],
    ['[ \\t\\r]*(?:\\n|$)', { token: '' }],
    ['', { token: '', switchTo: '@frontMatter' }],
  ],
  frontMatter: [
    [FENCE, { token: 'annotation', switchTo: '@root' }],
    ['[^\\S\\n]*#.*', { token: 'comment' }],
    [YAML_KEY, { token: 'variable' }],
    ['[^#]+', { token: '' }],
  ],
};

// ---- Lezer -----------------------------------------------------------------------------

/** Token names of the Lezer grammar, in a fixed order. */
export function lezerTokenNames(): string[] {
  return [...Object.values(LEZER_TOKENS).map(([n]) => n), 'Other'];
}

/** The `.grammar` file. Build it with `lezer-generator <file> -o <base>.parser.js`. */
export function lezerGrammar(g: Grammar, names: HighlightNames, tokensModule: string): string {
  const tokens = lezerTokenNames();
  return `// Generated by tools/gen-grammar from the ${names.id} grammar file. Do not edit.
// A highlighting grammar: the document is a flat list of tokens from the mode tokenizer.

@top Document { token* }

token { ${tokens.join(' | ')} }

@context modeContext from "${tokensModule}"

@external tokens modeTokens from "${tokensModule}" { ${tokens.join(', ')} }

@external propSource highlighting from "${tokensModule}"
`;
}

/**
 * A `far` row is matched against the text to its end, not against the lookahead cut at the next
 * trivia: a directive's rows, as where it ends depends on all the text after it. A row marked
 * {@link CLOSED} is tried only where a `}%%` follows, one marked {@link UNCLOSED} only where
 * none does. The tokenizer finds that out from where the last `}%%` is, not in the pattern: a
 * lookahead for `}%%` at every opener is quadratic in a text with many openers.
 */
type LezerRow = [
  pattern: string,
  token: string,
  push: string | null,
  pop: boolean,
  far?: 0 | 1 | 2,
  wideBol?: 1,
];
const CLOSED = 1;
const UNCLOSED = 2;

/** The mode of the Lezer tokenizer for the text an unclosed directive takes to its end. */
const DIRECTIVE_REST = '@directiveRest';

/**
 * The opener of a directive that no later `}%%` closes, up to where its argument starts, for a
 * trivia rule that is the `%%{ … }%%` span. Core's preprocess reads such a directive as v12 did
 * (D884): after the name, an optional `:` and whitespace (line breaks too), it takes the next
 * word and the whitespace behind it, or else the rest of the text. `\w` and `\s` are core's
 * `isWord` and `isSpace`. Only Lezer gets the rule: whether a `}%%` follows is a question about
 * all the text, which TextMate and Monarch, reading a line at a time, cannot answer (D905).
 * The pattern does not ask that question itself: see {@link LezerRow}.
 */
function unclosedDirective(r: LexRule): string | undefined {
  const span = spanOf(r);
  if (span?.end !== '\\}%%' || !span.begin.endsWith('%%\\{') || span.begin.startsWith('^'))
    return undefined;
  return `${span.begin}\\s*\\w+(?!\\w)\\s*(?::\\s*)?`;
}

/** The openers of {@link unclosedDirective}, one per directive trivia rule. */
const unclosedDirectives = (g: Grammar) => g.triviaRules.flatMap((r) => unclosedDirective(r) ?? []);

/** What every `far` row starts with (`%%{` after blanks), or a pattern that never matches. */
function farOpeners(g: Grammar): string {
  const begins = g.triviaRules.flatMap((r) =>
    unclosedDirective(r) === undefined ? [] : `(?:${spanOf(r)?.begin})`
  );
  return begins.length > 0 ? [...new Set(begins)].join('|') : '(?!)';
}

/**
 * Leading line-start lookbehinds that grammars use for rules valid only at the start of a line
 * (optionally after leading blanks). Because Lezer matches each rule on a slice starting at the
 * cursor, a lookbehind sees index 0 as a line start and matches mid-line; rewriting it to `^`
 * engages the tokenizer's `bol` (`atLineStart`) check instead (mermaid-js/mermaid#9241).
 * `wide` is set when the lookbehind permits any `[^\S\n]` blank (e.g. NBSP or form feed), not
 * only ASCII spaces and tabs.
 */
const LINE_START_LOOKBEHINDS: readonly [prefix: string, wide: boolean][] = [
  ['(?<=^|\\n)', false],
  ['(?<=(?:^|\\n)[\\t ]*)', false],
  ['(?<=(?:^|[\\n\\r])[\\t ]*)', false],
  ['(?<=(?:^|\\n)[^\\S\\n]*)', true],
  ['(?<![^\\n])', false],
];

function lezerPattern(pattern: string): { pattern: string; wide: boolean } {
  const hit = LINE_START_LOOKBEHINDS.find(([p]) => pattern.startsWith(p));
  return hit === undefined
    ? { pattern, wide: false }
    : { pattern: `^${pattern.slice(hit[0].length)}`, wide: hit[1] };
}

/**
 * The rows of rule `r`. A directive trivia rule gets three: the closed form, which a later
 * directive's `}%%` may close; the unclosed form with a word, one token; and the unclosed form
 * without, which opens {@link DIRECTIVE_REST}.
 */
function lezerRows(g: Grammar, r: LexRule, push: string | null, pop: boolean): LezerRow[] {
  const token = categoryOf(scopeOf(r));
  // Trivia rules only, as `FAR`, `TRIVIA` and `NEEDS_CLOSER` are built from those.
  const open = g.triviaRules.includes(r) ? unclosedDirective(r) : undefined;
  if (open === undefined) {
    const { pattern, wide } = lezerPattern(r.pattern);
    return [wide ? [pattern, token, push, pop, 0, 1] : [pattern, token, push, pop]];
  }
  return [
    [r.pattern, token, push, pop, CLOSED],
    [`${open}\\w+\\s*`, token, null, false, UNCLOSED],
    [open, token, DIRECTIVE_REST, false, UNCLOSED],
  ];
}

/**
 * Front matter for the Lezer tokenizer, read as Monarch and TextMate read it: a `---` fence
 * on the first non-blank line, at any indent, up to the next `---` line; an unclosed block
 * runs to the end of the text. The tokenizer starts in `@frontMatterStart` above `INITIAL`
 * (grammar modes have no `@`): it pops at once unless a fence follows blank lines, so a text
 * without front matter tokenizes as before. After the closing fence the stack is `INITIAL`
 * alone, as for a text with none. No trivia rule runs in these modes.
 */
const LEZER_OWN_MODES: Record<string, LezerRow[]> = {
  '@frontMatterStart': [
    ['(?=(?:[^\\S\\n]*\\n)*[^\\S\\n]*---[^\\S\\n]*(?:\\n|$))', 'Other', '@frontMatterOpen', true],
    ['', 'Other', null, true],
  ],
  '@frontMatterOpen': [
    [FENCE, 'Meta', '@frontMatterFirst', true],
    ['[^\\S\\n]*\\n', 'Other', null, false],
  ],
  // After the opening fence: ASCII-blank lines stay here; a fence on the first non-blank line is
  // the YAML's document marker (D894, D940).
  '@frontMatterFirst': [
    [FENCE, 'Meta', '@frontMatter', true],
    ['[ \\t\\r]*\\n', 'Other', null, false],
    ['', 'Other', '@frontMatter', true],
  ],
  '@frontMatter': [
    [FENCE, 'Meta', null, true],
    ['[^\\S\\n]*#[^\\n]*', 'Comment', null, false],
    [`^${YAML_KEY}`, 'Variable', null, false],
    ['[^#\\n]+|\\n', 'Other', null, false],
  ],
  // The rest of the text after an unclosed directive with no word argument: only a line or
  // paragraph separator ends it, and the directive takes that and the whitespace behind it
  // (D884). Entered only from a directive's rows (`lezerRows`).
  [DIRECTIVE_REST]: [
    ['[\\u2028\\u2029]\\s*', 'Meta', '@directiveTail', true],
    ['[^\\u2028\\u2029]+', 'Meta', null, false],
  ],
  // Whitespace behind the separator that the lookahead did not hold.
  '@directiveTail': [
    ['\\s+', 'Meta', null, false],
    ['', 'Other', null, true],
  ],
};

/** Mode table for the Lezer tokenizer: mode -> [pattern, token, push target, pop]. */
function lezerTable(g: Grammar): Record<string, LezerRow[]> {
  const table: Record<string, LezerRow[]> = { ...LEZER_OWN_MODES };
  const header = headerModes(g);
  for (const mode of ['INITIAL', ...g.modes]) {
    table[mode] = rulesIn(g, mode).flatMap((r) =>
      lezerRows(
        g,
        r,
        pushTarget(r) ?? (header.has(mode) && has(r, 'pop') ? SEEN : null),
        mode !== 'INITIAL' && has(r, 'pop')
      )
    );
  }
  if (header.size > 0) {
    const seen = rulesIn(g, 'INITIAL').map((rule) => seenView(g, rule));
    table[SEEN] = seen.flatMap((r) => lezerRows(g, r, pushTarget(r) ?? null, false));
  }
  return table;
}

/** The head of the tokenizer module: the imports and the tables built from the grammar. */
function lezerTokensHead(g: Grammar, names: HighlightNames, termsModule: string): string {
  const trivia = [...g.triviaRules.map((r) => r.pattern), ...unclosedDirectives(g)];
  const blanks = '[^\\S\\n]*';
  return `// Generated by tools/gen-grammar from the ${names.id} grammar file. Do not edit.
import { ContextTracker, ExternalTokenizer } from '@lezer/lr';
import { styleTags, tags as t } from '@lezer/highlight';
import * as TERMS from '${termsModule}';

/** mode -> [pattern, token, push target, pop] in priority order. */
const TABLE = ${JSON.stringify(lezerTable(g))};
/**
 * Trivia (comments, directives): no other token runs into one (the lexer never sees them).
 * Without the blanks a pattern starts with: see \`triviaFrom\`.
 */
const TRIVIA = ${JSON.stringify(trivia.map((p) => (p.startsWith(blanks) ? p.slice(blanks.length) : p)))}.map(
  (p) => new RegExp(p, p.startsWith('^') ? 'gm' : 'g')
);
/** Per trivia: whether blanks may stand before what its pattern in \`TRIVIA\` matches. */
const BLANKS_FIRST = ${JSON.stringify(trivia.map((p) => p.startsWith(blanks)))};
/** Per trivia: whether it matches only where a \`}%%\` follows (a closed directive). */
const NEEDS_CLOSER = ${JSON.stringify(g.triviaRules.map((r) => unclosedDirective(r) !== undefined))};
/** What every far rule starts with. */
const FAR = new RegExp(${JSON.stringify(farOpeners(g))}, 'y');
const MODES = Object.fromEntries(
  Object.entries(TABLE).map(([mode, rules]) => [
    mode,
    rules.map(([p, token, push, pop, far, wideBol]) => ({
      re: new RegExp(p, '${g.ignoreCase ? 'iy' : 'y'}'),
      term: TERMS[token],
      push,
      pop,
      far,
      bol: wideBol ? 1 : p.startsWith('^') ? 2 : 0,
    })),
  ])
);`;
}

/**
 * The tokenizer module the Lezer grammar imports: a context tracker holding the mode stack
 * and an external tokenizer running the mode's rules (first match wins). Imports the term
 * ids from `<base>.parser.terms.js`.
 */
export function lezerTokens(g: Grammar, names: HighlightNames, termsModule: string): string {
  const tags = Object.values(LEZER_TOKENS)
    .map(([n, t]) => `  ${n}: ${t},`)
    .join('\n');
  return `${lezerTokensHead(g, names, termsModule)}

${LEZER_TOKENIZER_BODY}export const highlighting = styleTags({
${tags}
});
`;
}
