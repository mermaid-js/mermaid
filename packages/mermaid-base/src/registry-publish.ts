/**
 * Sequencing and publication helpers for explicit diagram registrations (`Registry`).
 * Kept as named module-level helpers so `Registry` stays concise and V8 attributes exact
 * coverage to every branch.
 */

export type SequencedEntry<E> = E & { seq: number };
export type ExternalEntry<E> = E & { seq: number; latest: number };

const bySeq = (a: { readonly seq: number }, b: { readonly seq: number }): number => a.seq - b.seq;

/** Publishes a `{ replace: true }` first-party diagram override if no newer call superseded it. */
export function publishReplacedDiagram<E extends { readonly id: string | undefined }>(
  replaced: Map<string, SequencedEntry<E>>,
  entry: E,
  seq: number,
  replace: boolean
): boolean {
  const id = entry.id!;
  if (!replace)
    throw new TypeError(
      `"${id}" is a first-party diagram id or type; pass { replace: true } to replace it`
    );
  if ((replaced.get(id)?.seq ?? -1) > seq) return false;
  replaced.set(id, { ...entry, seq });
  return true;
}

/** Publishes an explicit third-party diagram, preserving its earliest detector position (D166, D588). */
export function publishExternalDiagram<E extends { readonly id: string | undefined }>(
  external: ExternalEntry<E>[],
  entry: E,
  seq: number,
  invalidateOrder: () => void
): boolean {
  const id = entry.id!;
  const at = external.findIndex((e) => e.id === id);
  const old = external[at];
  if (old && old.latest > seq) {
    // An earlier success can move the detector forward without replacing the newer plugin.
    old.seq = Math.min(old.seq, seq);
    external.sort(bySeq);
    invalidateOrder();
    return false;
  }
  const next: ExternalEntry<E> = { ...entry, seq: old?.seq ?? seq, latest: seq };
  if (old) external[at] = next;
  else external.push(next);
  external.sort(bySeq);
  return true;
}
