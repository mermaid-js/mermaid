/**
 * The sources of `differences.spec.ts`, here so the capture command captures v12's model of
 * each (`model-capture.ts`, #1611).
 */
import { listedSource } from '../capture/reader.ts';
import type { CorpusItem } from '../types.ts';

/**
 * Agentflow's listed differences that the parity snapshot does not see, because the model is
 * v12's and only a diagnostic differs: v13 warns where v12 was silent, or warns where v12
 * reported an error (spec #523). Each source is accepted by both, has v12's semantic model, and
 * gives the listed v13 diagnostics. The differences in accept/reject or in the model are in
 * `divergences/agentflow.json` (D463, YAML anchors) and
 * `parity.spec.ts`.
 */
export const DIFFERENCES: { id: string; source: string; codes: string[]; reason: string }[] = [
  {
    id: 'prototype keys',
    source: 'agentflow-beta\n a@{ __proto__: x, constructor: y, prototype: z, keep: 1 }',
    codes: ['YAML_UNSAFE_KEY', 'YAML_UNSAFE_KEY', 'YAML_UNSAFE_KEY'],
    reason:
      "v12 dropped `__proto__`, `constructor` and `prototype` keys silently (`stripPrototypeKeys`); core's YAML reader drops them with a `YAML_UNSAFE_KEY` warning each, for flowchart and front matter too (spec #523).",
  },
  {
    id: 'removed shape',
    source: 'agentflow-beta\n a@{ shape: cylinder }',
    codes: ['SHAPE_REMOVED'],
    reason:
      'v12 reported `SHAPE_REMOVED` as an error yet drew the diagram; v13 reports it as a warning at the block (D461; `v12.ts` reads v12 so).',
  },
  {
    id: 'silent drops',
    source:
      'agentflow-beta\n f@{ view: collapsed }\n flow f\n  a@{ view: collapsed }\n end\n f["Node"]\n connectors --> b\n c --> d\n connector c',
    codes: [
      'AGENTFLOW_METADATA_DROPPED',
      'AGENTFLOW_VIEW_IGNORED',
      'AGENTFLOW_NODE_DROPPED',
      'AGENTFLOW_RESERVED_ID',
      'AGENTFLOW_CONNECTOR_REPLACED',
    ],
    reason: "v12 dropped these silently; v13 keeps v12's model and warns once per kind (D464).",
  },
  {
    id: 'labels that are not text',
    source: 'agentflow-beta\n a@{ label: 5 }\n b@{ label: x, labelType: bogus }',
    codes: ['NODE_DATA_COERCED', 'NODE_DATA_COERCED'],
    reason:
      "v12 read a label that is not text through its sanitiser's `toString` and an unknown `labelType` as `markdown`, silently; v13 reads them the same and warns (pitfall 10).",
  },
];

/** A difference's capture item. */
export const differenceItem = (source: string): CorpusItem =>
  listedSource('agentflow-differences', source);
