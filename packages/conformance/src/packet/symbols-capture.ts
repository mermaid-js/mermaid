/**
 * What packet's language-service symbols spec (`service-symbols.spec.ts`) reads of v12's DB, for
 * the capture (`symbols-capture.ts`, D863): its field labels, in order, and its `accDescr`.
 */
import type { SymbolsCapture } from '../symbols-capture.ts';
import { packetAdapter } from './v13.ts';
import { packetV12Snapshot } from './v12.ts';
import type { PacketPieceSnapshot, PacketSnapshot } from './v12.ts';

export type PacketSymbols = Pick<PacketSnapshot, 'accDescr'> & {
  /** v12's field labels in order ({@link v12Fields}). */
  fields: string[];
};

const continuesOpen = (open: string | undefined, piece: PacketPieceSnapshot, i: number): boolean =>
  piece.length !== 4 && i === 0 && open === piece[2];

/**
 * v12's field labels in order. A piece v12 kept whole (it has `bits`) is a field; the pieces of
 * a split field run from row to row, each the last of its row but the final one.
 */
export function v12Fields(rows: PacketPieceSnapshot[][]): string[] {
  const out: string[] = [];
  let open: string | undefined;
  for (const row of rows) {
    row.forEach((piece, i) => {
      const label = piece[2];
      if (!continuesOpen(open, piece, i)) out.push(label);
      open = piece.length !== 4 && i === row.length - 1 ? label : undefined;
    });
  }
  return out;
}

export const symbolsCapture: SymbolsCapture<PacketSymbols> = {
  types: ['packet'],
  config: (text) => packetAdapter.v12ConfigFor?.(text),
  read(db) {
    const { accDescr, rows } = packetV12Snapshot(db);
    return { accDescr, fields: v12Fields(rows) };
  },
};
