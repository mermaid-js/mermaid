import { parseColor } from '@mermaid-js/core/theme';
import type { StyledTextRun, TextRole } from './index.ts';

const ESC = String.fromCharCode(27);
const RESET = ESC + '[0m';
const PALETTE = [36, 33, 35, 32, 34, 31];
const ROLES: Record<TextRole, number> = {
  label: 39,
  border: 90,
  connector: 36,
  axis: 90,
  series: 35,
  fill: 39,
};

/** Only LF separates rows. Replace data-derived control characters before writing to a terminal. */
export function printable(text: string): string {
  return text.replace(/[^\P{Cc}\n]/gu, '�');
}

function rgbCodes(value: string | undefined, plane: 38 | 48): string | undefined {
  const rgba = value && parseColor(value);
  if (!rgba || rgba[3] === 0) return undefined;
  return [plane, 2, ...rgba.slice(0, 3).map(Math.round)].join(';');
}

function paletteCode({ role, series }: StyledTextRun): number | undefined {
  if (series !== undefined && Number.isSafeInteger(series) && series >= 0)
    return PALETTE[series % PALETTE.length];
  return role && Object.hasOwn(ROLES, role) ? ROLES[role] : undefined;
}

function sgr(run: StyledTextRun): string {
  const { style } = run;
  const codes = [
    style?.bold && 1,
    style?.italic && 3,
    rgbCodes(style?.foreground, 38) ?? paletteCode(run),
    rgbCodes(style?.background, 48),
  ].filter(Boolean);
  return codes.length ? ESC + '[' + codes.join(';') + 'm' : '';
}

/** Every row starts and ends in the host terminal's default style. */
export function ansiRows(rows: readonly (readonly StyledTextRun[])[]): string {
  return rows
    .map((row) => {
      let line = '',
        active = '';
      for (const run of row) {
        const next = sgr(run);
        if (next !== active) line += (active ? RESET : '') + next;
        line += run.text.replace(/\p{Cc}/gu, '�');
        active = next;
      }
      return line + (active ? RESET : '');
    })
    .join('\n');
}
