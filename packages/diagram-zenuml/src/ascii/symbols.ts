// Participant kind → text-box form table (D82). Kinds absent from the table are drawn as
// plain square boxes and reported once in an `ASCII_SHAPE` warning.
import type { BoxOptions } from '@mermaid-js/core/ascii';
import type { ZenumlParticipantKind } from '../model.ts';

const FORMS: Readonly<Partial<Record<ZenumlParticipantKind, BoxOptions>>> = {
  participant: {},
  actor: { form: 'rounded' },
  database: { form: 'caps' },
  starter: {},
};

/** The box options a participant kind draws with, or undefined when it has no distinct text form. */
export function symbolForm(kind: ZenumlParticipantKind): BoxOptions | undefined {
  return FORMS[kind];
}
