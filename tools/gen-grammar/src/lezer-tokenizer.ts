/**
 * The part of the Lezer tokenizer module that does not depend on the grammar, as source text.
 * `lezerTokens` in highlight.ts writes it behind the tables it builds from a grammar (`TABLE`,
 * `TRIVIA`, `BLANKS_FIRST`, `NEEDS_CLOSER`, `FAR`, `MODES`), which this code reads.
 */
export const LEZER_TOKENIZER_BODY = `/** An immutable mode stack. */
class Modes {
  constructor(stack) {
    this.stack = stack;
    let h = 0;
    for (const m of stack.join('/')) h = (h * 31 + m.charCodeAt(0)) | 0;
    this.hash = h;
  }
  get top() {
    return this.stack[this.stack.length - 1];
  }
  apply(rule) {
    let stack = this.stack;
    if (rule.pop && stack.length > 1) stack = stack.slice(0, -1);
    if (rule.push) stack = [...stack, rule.push];
    return stack === this.stack ? this : new Modes(stack);
  }
}
/** The tokenizer's own modes (\`@…\`) sit above the grammar's; front matter starts the text. */
const START = new Modes(['INITIAL', '@frontMatterStart']);

/** How far a token may look ahead. Each token depends on this much text (incremental reuse). */
const LOOKAHEAD = 4096;

/**
 * The first match of trivia \`i\` that starts at or after \`from\` in \`s\`: [start, end], or
 * null. The blanks a trivia starts with are not in its pattern: searched for, they are read
 * again from every position of a long run of blanks. They are found behind the match instead.
 * A trivia whose blanks start before \`from\` is not one that starts there: it is the token at
 * the position before, blanks included, and cuts nothing.
 */
function triviaFrom(i, s, from) {
  for (let m; (m = triviaAt(i, s, from)); from = m.index + Math.max(m[0].length, 1)) {
    let at = m.index;
    while (BLANKS_FIRST[i] && at > 0 && BLANK.test(s[at - 1])) at--;
    if (at >= from) return [at, m.index + m[0].length];
  }
  return null;
}
function triviaAt(i, s, from) {
  TRIVIA[i].lastIndex = from;
  return TRIVIA[i].exec(s);
}
const BLANK = /[^\\S\\n]/;

/** The first trivia match at or after \`from\` in \`s\`, at most \`limit\` ends; -1 if none. */
function triviaCut(s, from, limit) {
  let cut = -1;
  const closer = s.includes('}%%');
  for (let i = 0; i < TRIVIA.length; i++) {
    const m = NEEDS_CLOSER[i] && !closer ? null : triviaFrom(i, s, from);
    if (m && m[1] <= limit && (cut < 0 || m[0] < cut)) cut = m[0];
  }
  return cut;
}

/**
 * Per Lezer input (immutable while it is parsed): its text and, per trivia rule, the last
 * match found, so a token's trivia search reuses the one before. Matches do not depend on
 * where the search starts, so a match found from \`a\` is the first one from any \`b\` in
 * [a, match]. Single-range inputs only; others read char by char (\`aheadSlow\`).
 */
const texts = new WeakMap();
function textOf(input) {
  const inner = input.input;
  const range = input.ranges[0];
  let entry = texts.get(inner);
  if (!entry || entry.from !== range.from || entry.to !== range.to) {
    entry = {
      from: range.from,
      to: range.to,
      text: inner.read(range.from, range.to),
      found: TRIVIA.map(() => ({ from: Infinity, at: -1, end: -1 })),
      close: { from: Infinity, at: -1 },
    };
    texts.set(inner, entry);
  }
  return entry;
}

/**
 * The first trivia start in (from, end) whose match ends by \`end\`; \`end\` if none. A
 * directive may end later: its rules read all the text (\`farMatch\`), and \`entry.reach\` is
 * how far the cut depends on it.
 */
function nextTrivia(entry, from, end) {
  let cut = end;
  let exact = true;
  entry.reach = 0;
  for (let i = 0; i < TRIVIA.length; i++) {
    const f = entry.found[i];
    if (!(f.from <= from && (f.at < 0 || from <= f.at))) {
      // A closed directive is not searched for where no \`}%%\` follows: the search would
      // read the text to its end from every opener.
      const closed = !NEEDS_CLOSER[i] || closerFrom(entry, from) >= 0;
      const m = closed ? triviaFrom(i, entry.text, from) : null;
      f.from = from;
      f.at = m ? m[0] : -1;
      f.end = m ? m[1] : -1;
    }
    if (f.at >= 0 && f.at < cut) {
      const unclosed = i >= NEEDS_CLOSER.length;
      if (f.end <= end) cut = f.at;
      else if (unclosed || NEEDS_CLOSER[i]) {
        cut = f.at;
        entry.reach = unclosed ? entry.text.length : f.end;
      } else exact = false; // runs past the lookahead: the window may hold another match
    }
  }
  return exact ? cut : -1;
}

/**
 * The text a token is matched against: the lookahead, cut at the next trivia unless \`whole\`
 * (the tokenizer's own modes, where no trivia rule runs).
 */
function ahead(input, whole) {
  if (!input.input || !input.ranges || input.ranges.length !== 1) return aheadSlow(input, whole);
  const entry = textOf(input);
  const at = input.pos - entry.from;
  const end = Math.min(at + LOOKAHEAD, entry.text.length);
  if (end <= at) return '';
  input.peek(end - at - 1); // record the lookahead, as reading each character would
  if (whole) return entry.text.slice(at, end);
  const cut = nextTrivia(entry, at + 1, end);
  if (entry.reach > end) input.peek(entry.reach - at - 1);
  if (cut >= 0) return entry.text.slice(at, cut);
  const s = entry.text.slice(at, end);
  const c = triviaCut(s, 1, s.length);
  return c < 0 ? s : s.slice(0, c);
}

function aheadSlow(input, whole) {
  let s = '';
  for (let i = 0; i < LOOKAHEAD; i++) {
    const c = input.peek(i);
    if (c < 0) break;
    s += String.fromCharCode(c);
  }
  if (whole) return s;
  const cut = triviaCut(s, 1, s.length);
  return cut < 0 ? s : s.slice(0, cut);
}

/**
 * The first \`}%%\` at or after \`pos\` in the entry's text; -1 if none. A search serves every
 * position up to what it found, and a failed one every later position, so the searches of one
 * text are linear in its length, as core's scan is (D884).
 */
function closerFrom(entry, pos) {
  const c = entry.close;
  if (!(c.from <= pos && (c.at < 0 || pos <= c.at))) {
    c.from = pos;
    c.at = entry.text.indexOf('}%%', pos);
  }
  return c.at;
}

/**
 * A \`far\` rule's match at the input position, against the text to its end: where a
 * directive ends depends on all the text after it. A closed rule (1) is tried only where a
 * \`}%%\` follows and an unclosed one (2) only where none does; the token of an unclosed one
 * depends on the text to its end. Inputs of several ranges have no such text: there the rule
 * sees what the other rules see.
 */
function farMatch(rule, input, text) {
  const closed = rule.far === 1;
  const ranged = !input.input || !input.ranges || input.ranges.length !== 1;
  if (ranged) return text.includes('}%%') === closed ? rule.re.exec(text) : null;
  const entry = textOf(input);
  const at = input.pos - entry.from;
  if (closerFrom(entry, at) >= 0 !== closed) return null;
  rule.re.lastIndex = at;
  const m = rule.re.exec(entry.text);
  // The last character: a peek past the end of the text records nothing.
  if (m) input.peek(closed ? m[0].length : entry.text.length - at - 1);
  return m;
}

/** Whether only blanks stand between the line start and the input position. */
function atLineStart(input) {
  let k = -1;
  while (input.peek(k) === 32 || input.peek(k) === 9) k--;
  const c = input.peek(k);
  return c < 0 || c === 10 || c === 13;
}

/** The next token: [term, length, modes after it]; empty matches only change the mode. */
function next(modes, input) {
  const text = ahead(input, inOwnMode(modes));
  if (text.length === 0) return undefined;
  // The tokenizer and then the context tracker's shift ask for the same token.
  // The key is the (immutable) Lezer input when there is one, else the text.
  const key = input.input && input.ranges ? input.input : text;
  if (
    last.modes === modes &&
    last.pos === input.pos &&
    last.key === key &&
    last.ranges === input.ranges
  )
    return last.result;
  const result = match(modes, input, text);
  last = { modes, pos: input.pos, key, ranges: input.ranges, result };
  return result;
}
let last = { modes: undefined, pos: -1, key: undefined, ranges: undefined, result: undefined };

/** Whether the top mode is one of the tokenizer's own (\`@…\`): no trivia cuts the text. */
const inOwnMode = (modes) => modes.top.charCodeAt(0) === 64;

function match(modes, input, text) {
  // A \`^\` rule matches only at a line start (the regex sees the text from here on).
  const bol = atLineStart(input);
  // Far rules are tried only where one may start: one test per token, not one per rule.
  FAR.lastIndex = 0;
  const far = FAR.test(text);
  let whole = inOwnMode(modes);
  for (let guard = 0; guard < 8; guard++) {
    // Left an own mode without reading anything: the diagram's rules see trivia cuts.
    if (whole && !inOwnMode(modes)) {
      text = ahead(input, false);
      whole = false;
    }
    let changed = false;
    for (const rule of MODES[modes.top] ?? []) {
      if ((rule.bol && !bol) || (rule.far && !far)) continue;
      rule.re.lastIndex = 0;
      const m = rule.far ? farMatch(rule, input, text) : rule.re.exec(text);
      if (!m) continue;
      if (m[0].length > 0) return [rule.term, m[0].length, modes.apply(rule)];
      if (rule.push || rule.pop) {
        const after = modes.apply(rule);
        if (after !== modes) {
          modes = after;
          changed = true;
          break;
        }
      }
    }
    if (!changed) break;
  }
  return [TERMS.Other, 1, modes];
}

export const modeContext = new ContextTracker({
  start: START,
  shift(context, term, stack, input) {
    const r = next(context, input);
    return r ? r[2] : context;
  },
  hash: (context) => context.hash,
  strict: false,
});

export const modeTokens = new ExternalTokenizer(
  (input, stack) => {
    const r = next(stack.context, input);
    if (r) input.acceptToken(r[0], r[1]);
  },
  { contextual: true }
);

`;
