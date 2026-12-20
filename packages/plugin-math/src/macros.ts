// cspell:words texvc mathrm mathbb infty natnums cnums newcommand phasorangle notni mathjax
// cspell:words textmd textnormal llbracket rrbracket mkern argmax argmin operatorname plim
// cspell:words cotg arctg arcctg cosec vcentcolon vcentercolon minuso mathrlap mathchoice
// cspell:words horizontalstrike medspace thickspace raisebox utilde underset widetilde
// cspell:words xtwoheadrightarrow xtwoheadleftarrow xlongequal xtofrom widecheck Overrightarrow
// cspell:words overgroup undergroup overlinesegment underlinesegment overbracket underbracket
// cspell:words mathtools mathtoolsset newtagform renewtagform usetagform definecolor newcolumntype
// cspell:words notag nonumber textit boldsymbol mathbf mathopen mathclose ddag mathring
// cspell:words mathbin scriptstyle Aboxed extpfeil Newextarrow mathaccent mathaccents
import { Configuration } from '@mathjax/src/js/input/tex/Configuration.js';
import { CommandMap } from '@mathjax/src/js/input/tex/TokenMap.js';
import type TexParser from '@mathjax/src/js/input/tex/TexParser.js';
import BaseMethods from '@mathjax/src/js/input/tex/base/BaseMethods.js';
import NodeUtil from '@mathjax/src/js/input/tex/NodeUtil.js';
import { ParseUtil } from '@mathjax/src/js/input/tex/ParseUtil.js';
import { AmsMethods } from '@mathjax/src/js/input/tex/ams/AmsMethods.js';
import { MmlMo } from '@mathjax/src/js/core/MmlTree/MmlNodes/mo.js';

/**
 * Names v12's KaTeX knows and MathJax's loaded TeX packages do not: KaTeX's texvc.sty block
 * (MediaWiki's names), `\notni`, `\relax` (MathJax has it only in `newcommand`, left out below),
 * `\notag`/`\nonumber` (no-ops since `tags: 'none'`; MathJax's built-in `NoTags.finalize` wraps
 * a standalone `\notag` in a full-width table), KaTeX aliases (`\bm`, `\emph`, `\argmax`, …),
 * and enclosures (`\phase`, `\angl`, `\sout`).
 */
export const KATEX_MACROS: Readonly<Record<string, string | readonly [string, number]>> = {
  // texvc (MediaWiki) names
  darr: '\\downarrow',
  dArr: '\\Downarrow',
  Darr: '\\Downarrow',
  lang: '\\langle',
  rang: '\\rangle',
  uarr: '\\uparrow',
  uArr: '\\Uparrow',
  Uarr: '\\Uparrow',
  N: '\\mathbb{N}',
  R: '\\mathbb{R}',
  Z: '\\mathbb{Z}',
  alef: '\\aleph',
  alefsym: '\\aleph',
  Alpha: '\\mathrm{A}',
  Beta: '\\mathrm{B}',
  bull: '\\bullet',
  Chi: '\\mathrm{X}',
  clubs: '\\clubsuit',
  cnums: '\\mathbb{C}',
  Complex: '\\mathbb{C}',
  Dagger: '\\ddagger',
  diamonds: '\\diamondsuit',
  empty: '\\emptyset',
  Epsilon: '\\mathrm{E}',
  Eta: '\\mathrm{H}',
  exist: '\\exists',
  harr: '\\leftrightarrow',
  hArr: '\\Leftrightarrow',
  Harr: '\\Leftrightarrow',
  hearts: '\\heartsuit',
  image: '\\Im',
  infin: '\\infty',
  Iota: '\\mathrm{I}',
  isin: '\\in',
  Kappa: '\\mathrm{K}',
  larr: '\\leftarrow',
  lArr: '\\Leftarrow',
  Larr: '\\Leftarrow',
  lrarr: '\\leftrightarrow',
  lrArr: '\\Leftrightarrow',
  Lrarr: '\\Leftrightarrow',
  Mu: '\\mathrm{M}',
  natnums: '\\mathbb{N}',
  Nu: '\\mathrm{N}',
  Omicron: '\\mathrm{O}',
  plusmn: '\\pm',
  rarr: '\\rightarrow',
  rArr: '\\Rightarrow',
  Rarr: '\\Rightarrow',
  real: '\\Re',
  reals: '\\mathbb{R}',
  Reals: '\\mathbb{R}',
  Rho: '\\mathrm{P}',
  sdot: '\\cdot',
  sect: '\\S',
  spades: '\\spadesuit',
  sub: '\\subset',
  sube: '\\subseteq',
  supe: '\\supseteq',
  Tau: '\\mathrm{T}',
  thetasym: '\\vartheta',
  weierp: '\\wp',
  Zeta: '\\mathrm{Z}',
  notni: '\\not\\ni',
  relax: '',
  // Equation numbers are off (`tags: 'none'`), so removing one is a no-op (#1683).
  notag: '',
  nonumber: '',
  // Text and bold aliases
  emph: ['\\textit{#1}', 1],
  textmd: ['\\textnormal{#1}', 1],
  bm: ['\\boldsymbol{#1}', 1],
  bold: ['\\mathbf{#1}', 1],
  // Delimiters
  llbracket: '\\mathopen{[\\mkern-3.2mu[}',
  rrbracket: '\\mathclose{]\\mkern-3.2mu]}',
  // Operator names
  argmax: '\\operatorname*{arg\\,max}',
  argmin: '\\operatorname*{arg\\,min}',
  plim: '\\operatorname*{plim}',
  tg: '\\operatorname{tg}',
  ctg: '\\operatorname{ctg}',
  cotg: '\\operatorname{cotg}',
  arctg: '\\operatorname{arctg}',
  arcctg: '\\operatorname{arcctg}',
  ch: '\\operatorname{ch}',
  sh: '\\operatorname{sh}',
  th: '\\operatorname{th}',
  cth: '\\operatorname{cth}',
  cosec: '\\operatorname{cosec}',
  // Colon relations (mathtools names `\vcentcolon` as `\vcentercolon`)
  vcentcolon: '\\vcentercolon',
  ratio: '\\vcentercolon',
  // Symbols
  pounds: '\\text{\u00A3}',
  P: '\\text{\u00B6}',
  copyright: '\\text{\u00A9}',
  degree: '\\text{\u00B0}',
  dag: '\\dagger',
  ddag: '\\ddagger',
  lq: '\\text{\u2018}',
  rq: '\\text{\u2019}',
  aa: '\\mathring{\\mathrm{a}}',
  minuso:
    '\\mathbin{{\\mathrlap{\\mathchoice{\\kern{0.145em}}{\\kern{0.145em}}{\\kern{0.1015em}}{\\kern{0.0725em}}\\circ}{-}}}',
  KaTeX:
    '\\mathrm{K}\\kern-.17em\\raise.21em{\\scriptstyle\\mathrm{A}}\\kern-.15em\\mathrm{T}\\kern-.14em\\lower.5ex{\\mathrm{E}}\\kern-.115em\\mathrm{X}',
  // Lines and enclosures
  phase: ['\\enclose{phasorangle}{#1}', 1],
  angl: ['\\enclose{actuarial}{#1}', 1],
  sout: ['\\enclose{horizontalstrike}{#1}', 1],
  // Spacing and positioning
  medspace: '\\:',
  thickspace: '\\;',
  raisebox: ['\\raise #1\\hbox{#2}', 2],
  // Over and under
  overlinesegment: ['\\overbracket[0.06em][0.2em]{#1}', 1],
  underlinesegment: ['\\underbracket[0.06em][0.2em]{#1}', 1],
};

/**
 * Stateful commands from loaded TeX packages (`ams`, `base`, `color`, `mathtools`) that mutate
 * MathJax's shared command, colour, column-type, or tag tables across calls. Blocked so one
 * formula cannot change a later formula (#9094, #9233, R-ARCH-6).
 */
export const BLOCKED_STATEFUL_COMMANDS = [
  // ams
  'DeclareMathOperator',
  // color
  'definecolor',
  // base
  'newcolumntype',
  // mathtools
  'DeclarePairedDelimiter',
  'DeclarePairedDelimiterX',
  'DeclarePairedDelimiterXPP',
  'DeclarePairedDelimiters',
  'DeclarePairedDelimitersX',
  'DeclarePairedDelimitersXPP',
  'MakeAboxedCommand',
  'mathtoolsset',
  'newtagform',
  'renewtagform',
  'usetagform',
] as const;

function refuseCommand(_parser: unknown, name: string): never {
  throw new Error(`Undefined control sequence ${name}`);
}

/**
 * Like `BaseMethods.UnderOver`, but takes `'over'`/`'under'` explicitly instead of inspecting
 * `name.charAt(1) === 'o'` (which placed uppercase `\Overrightarrow` under its base, #9232).
 */
function overUnder(
  parser: TexParser,
  name: string,
  codePoint: string,
  pos: 'over' | 'under',
  stack = false
): void {
  const entity = NodeUtil.createEntity(codePoint);
  const mo = parser.create('token', 'mo', { stretchy: true, accent: true }, entity);
  if (entity.match(MmlMo.mathaccentsWithWidth)) {
    mo.setProperty('mathaccent', false);
  }
  const base = parser.ParseArg(name);
  parser.Push(ParseUtil.underOver(parser, base, mo, pos, stack));
}

/**
 * Registers the `mermaid-katex` TeX package, loaded last so KaTeX aliases and R-ARCH-6 blocks
 * take precedence over built-in packages (`base`, `ams`, `color`, `mathtools`).
 */
export function registerKatexPackage(): void {
  const entries: Record<string, unknown> = {
    // Extensible arrows from extpfeil (reusing AmsMethods.xArrow without loading stateful \Newextarrow)
    xtwoheadrightarrow: [AmsMethods.xArrow, 0x21a0, 12, 16],
    xtwoheadleftarrow: [AmsMethods.xArrow, 0x219e, 17, 13],
    xlongequal: [AmsMethods.xArrow, 0x003d, 7, 7],
    xtofrom: [AmsMethods.xArrow, 0x21c4, 12, 12],
    // Stretchy accents and over/under symbols (D933 for \widecheck and \utilde sizing)
    widecheck: [BaseMethods.Accent, '02C7', true],
    Overrightarrow: [overUnder, '21D2', 'over'],
    utilde: [overUnder, '02DC', 'under'],
    overgroup: [BaseMethods.UnderOver, '23DC'],
    undergroup: [BaseMethods.UnderOver, '23DD'],
  };
  for (const [name, def] of Object.entries(KATEX_MACROS)) {
    entries[name] =
      typeof def === 'string' ? [BaseMethods.Macro, def] : [BaseMethods.Macro, ...def];
  }
  for (const name of BLOCKED_STATEFUL_COMMANDS) {
    entries[name] = refuseCommand;
  }
  new CommandMap('mermaid-katex-macros', entries as ConstructorParameters<typeof CommandMap>[1]);
  Configuration.create('mermaid-katex', { handler: { macro: ['mermaid-katex-macros'] } });
}
