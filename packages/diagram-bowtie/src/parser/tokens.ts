import { FIRST_DIAGRAM_KIND } from '@mermaid-js/core/parser-kit';

const F = FIRST_DIAGRAM_KIND;

/** Names match the EBNF terminals through the generator's usual case conversion. */
export const T = {
  Header: F,
  Hazard: F + 1,
  TopEvent: F + 2,
  Threat: F + 3,
  PreventiveBarrier: F + 4,
  MitigativeBarrier: F + 5,
  Consequence: F + 6,
  ThreatPath: F + 7,
  ConsequencePath: F + 8,
  Id: F + 9,
  String: F + 10,
  Arrow: F + 11,
  Title: F + 12,
  AccTitle: F + 13,
  AccDescr: F + 14,
} as const;

export const NODE_KINDS = [
  T.Hazard,
  T.TopEvent,
  T.Threat,
  T.PreventiveBarrier,
  T.MitigativeBarrier,
  T.Consequence,
] as const;

export const STATEMENT_KINDS = [
  ...NODE_KINDS,
  T.ThreatPath,
  T.ConsequencePath,
  T.Title,
  T.AccTitle,
  T.AccDescr,
] as const;

export const KEYWORDS: Readonly<Record<string, number>> = {
  'bowtie-beta': T.Header,
  hazard: T.Hazard,
  topEvent: T.TopEvent,
  threat: T.Threat,
  preventiveBarrier: T.PreventiveBarrier,
  mitigativeBarrier: T.MitigativeBarrier,
  consequence: T.Consequence,
  threatPath: T.ThreatPath,
  consequencePath: T.ConsequencePath,
};
