/**
 * When each label of an issue was last added, from its LABELED_EVENT timeline (D954). The
 * GraphQL API hands the timeline over in pages, newest last; these helpers say whether the
 * pages read so far are enough and fold older pages in. Nothing here calls GitHub.
 */
export interface LabeledEvent {
  readonly createdAt: string;
  readonly label: { readonly name: string } | null;
}

/** Label name → when it was last added in `events`. The timeline is oldest first. */
export const lastLabeled = (events: readonly (LabeledEvent | null)[]): Record<string, string> =>
  Object.fromEntries(
    events.flatMap((event) => (event?.label ? [[event.label.name, event.createdAt] as const] : []))
  );

/** The labels an issue carries whose last addition is not in `labeledAt` yet. */
export const missingLabels = (
  labels: readonly string[],
  labeledAt: Readonly<Record<string, string>>
): string[] => labels.filter((label) => labeledAt[label] === undefined);

/** `labeledAt` with an older page folded in: what the newer pages already know wins. */
export const withOlder = (
  labeledAt: Readonly<Record<string, string>>,
  older: readonly (LabeledEvent | null)[]
): Record<string, string> => ({ ...lastLabeled(older), ...labeledAt });
