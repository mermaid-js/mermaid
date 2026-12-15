/**
 * The ASCII tab's own state (#9310), kept like the shell's selectors: in the URL
 * (`asciiCharset`, `asciiPadding`, `asciiWidth`) and in localStorage
 * (`devExplorer.ascii.*`). The ruler is a view preference, so it lives in localStorage only.
 *
 * An unset option is left out of the render's explicit `ascii` options, so the diagram's own
 * `ascii` config (front matter, directives) and mermaid's defaults decide (D79, D77, D84).
 */
import type { AsciiRenderOptions } from './render.ts';
import { readStorage, readUrlParam, setUrlParams, writeStorage } from './settings.ts';

export type AsciiCharset = NonNullable<AsciiRenderOptions['charset']>;
export type AsciiPadding = NonNullable<AsciiRenderOptions['padding']>;
export const ASCII_CHARSETS: readonly AsciiCharset[] = ['unicode', 'ascii'];
export const ASCII_PADDINGS: readonly AsciiPadding[] = ['compact', 'roomy'];

/** The tab's controls; `undefined` is "not set". */
export interface AsciiSettings {
  readonly charset?: AsciiCharset;
  readonly padding?: AsciiPadding;
  readonly maxWidth?: number;
  readonly ruler: boolean;
}

const PARAM = { charset: 'asciiCharset', padding: 'asciiPadding', maxWidth: 'asciiWidth' } as const;
const KEY = {
  charset: 'devExplorer.ascii.charset',
  padding: 'devExplorer.ascii.padding',
  maxWidth: 'devExplorer.ascii.maxWidth',
  ruler: 'devExplorer.ascii.ruler',
} as const;

/** A column count the API accepts (a whole number ≥ 1), else `undefined`. */
export function parseMaxWidth(value: string | null | undefined): number | undefined {
  if (!value || !/^\d+$/.test(value.trim())) return undefined;
  const n = Number(value.trim());
  return n >= 1 ? n : undefined;
}

function pick<T extends string>(name: keyof typeof PARAM, allowed: readonly T[]): T | undefined {
  return [readUrlParam(PARAM[name]), readStorage(KEY[name])].find(
    (v): v is T => v !== null && (allowed as readonly string[]).includes(v)
  );
}

/** The settings from the URL, else localStorage, keeping only values the API takes. */
export function loadAsciiSettings(): AsciiSettings {
  const width = [readUrlParam(PARAM.maxWidth), readStorage(KEY.maxWidth)]
    .map(parseMaxWidth)
    .find((n) => n !== undefined);
  return {
    charset: pick('charset', ASCII_CHARSETS),
    padding: pick('padding', ASCII_PADDINGS),
    ...(width === undefined ? {} : { maxWidth: width }),
    ruler: readStorage(KEY.ruler) === '1',
  };
}

/** Saves to both the URL and localStorage (the ruler to localStorage only). */
export function saveAsciiSettings(settings: AsciiSettings): void {
  const width = settings.maxWidth === undefined ? undefined : String(settings.maxWidth);
  writeStorage(KEY.charset, settings.charset);
  writeStorage(KEY.padding, settings.padding);
  writeStorage(KEY.maxWidth, width);
  writeStorage(KEY.ruler, settings.ruler ? '1' : undefined);
  setUrlParams({
    [PARAM.charset]: settings.charset,
    [PARAM.padding]: settings.padding,
    [PARAM.maxWidth]: width,
  });
}

/** The render's explicit `ascii` options: only the keys that are set. */
export function asciiRenderOptions(settings: AsciiSettings): AsciiRenderOptions {
  return {
    ...(settings.charset ? { charset: settings.charset } : {}),
    ...(settings.padding ? { padding: settings.padding } : {}),
    ...(settings.maxWidth === undefined ? {} : { maxWidth: settings.maxWidth }),
  };
}
