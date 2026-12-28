/** Bowtie's supplied declarations; no probability or effectiveness is inferred. */
export type BowtieNodeKind =
  | 'hazard'
  | 'topEvent'
  | 'threat'
  | 'preventiveBarrier'
  | 'mitigativeBarrier'
  | 'consequence';

export type BowtiePathKind = 'threatPath' | 'consequencePath';

export interface BowtieNode {
  readonly id: string;
  readonly kind: BowtieNodeKind;
  readonly label: string;
  readonly ast: string;
}

export interface BowtiePath {
  readonly kind: BowtiePathKind;
  readonly nodes: readonly string[];
  readonly ast: string;
}

export interface BowtieModel {
  readonly title?: string;
  readonly accTitle: string;
  readonly accDescr: string;
  readonly nodes: readonly BowtieNode[];
  readonly paths: readonly BowtiePath[];
}
