// cspell:ignore thumbsup thumbsdown
/**
 * ZenUML emoji shortcodes (`[rocket]`), as `@zenuml/core` 4.17.0 draws them: its built-in
 * table, the one it uses when no icon registry is connected.
 */
const EMOJI: Readonly<Record<string, string>> = {
  check: '✅',
  x: '❌',
  warning: '⚠️',
  exclamation: '❗',
  question: '❓',
  bulb: '💡',
  eyes: '👀',
  rocket: '🚀',
  fire: '🔥',
  zap: '⚡',
  boom: '💥',
  sparkles: '✨',
  tada: '🎉',
  confetti_ball: '🎊',
  lock: '🔒',
  unlock: '🔓',
  key: '🔑',
  gear: '⚙️',
  hammer: '🔨',
  wrench: '🔧',
  package: '📦',
  email: '📧',
  link: '🔗',
  clipboard: '📋',
  bookmark: '🔖',
  speech_balloon: '💬',
  thought_balloon: '💭',
  bell: '🔔',
  megaphone: '📣',
  cloud: '☁️',
  sun: '☀️',
  star: '⭐',
  globe: '🌐',
  arrow_right: '➡️',
  arrow_left: '⬅️',
  arrow_up: '⬆️',
  arrow_down: '⬇️',
  wave: '👋',
  thumbsup: '👍',
  thumbsdown: '👎',
  computer: '💻',
  iphone: '📱',
  robot: '🤖',
  bug: '🐛',
  database: '🗄️',
  server: '🖥️',
  api: '🔌',
  gateway: '🚪',
  queue: '📬',
  cache: '⚡',
  service: '⚙️',
  processor: '🔄',
  store: '🏪',
  worker: '👷',
  container: '📦',
  network: '🌐',
  chart: '📊',
  chart_with_upwards_trend: '📈',
  chart_with_downwards_trend: '📉',
  inbox_tray: '📥',
  outbox_tray: '📤',
  file_folder: '📁',
  hourglass: '⏳',
  clock: '🕐',
  stopwatch: '⏱️',
  heavy_check_mark: '✔️',
  heavy_multiplication_x: '✖️',
  red: '🔴',
  red_circle: '🔴',
  green_circle: '🟢',
  blue_circle: '🔵',
  white_circle: '⚪',
  black_circle: '⚫',
  heart: '❤️',
  shield: '🛡️',
  coffee: '☕',
  pizza: '🍕',
  car: '🚗',
  bus: '🚌',
  airplane: '✈️',
  ship: '🚢',
  floppy_disk: '💾',
  cd: '💿',
  satellite: '🛰️',
  factory: '🏭',
  hospital: '🏥',
  bank: '🏦',
  construction: '🚧',
  recycle: '♻️',
  receipt: '🧾',
  cart: '🛒',
  cylinder: '🪨',
  dollar: '💵',
};

/** The glyph of a shortcode, or the shortcode itself when it is not known (ZenUML draws it as text). */
export function emojiGlyph(name: string): string {
  return Object.hasOwn(EMOJI, name) ? EMOJI[name]! : name;
}

/**
 * `text` with each `[name]` or `[a, b]` whose names include a known shortcode (or a `:name:` one) replaced by the
 * glyphs; any other bracket text stays as written.
 */
export function resolveEmoji(text: string): string {
  if (!text.includes('[')) return text;
  // No `[` inside, as in the lexer: each scan stops at the next `[`, so the replace stays linear.
  return text.replace(/\[([^[\]\n]+)\]/g, (whole, inner: string) => {
    const glyphs: string[] = [];
    for (const value of inner.split(',').map((name) => name.trim())) {
      const colon = /^:(.+):$/.exec(value);
      if (colon) glyphs.push(emojiGlyph(colon[1]!));
      // Red is the only built-in emoji whose bare name is a Core text style.
      else if (value !== 'red' && Object.hasOwn(EMOJI, value)) glyphs.push(EMOJI[value]!);
    }
    return glyphs.length > 0 ? glyphs.join('') : whole;
  });
}
