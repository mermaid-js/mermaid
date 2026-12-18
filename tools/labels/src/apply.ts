/**
 * Migration step 2 of D954: the label calls that apply a sync plan's renames and then its
 * creates. Nothing here talks to GitHub; sync-cli.ts sends the calls through github.ts.
 *
 * It never deletes, never updates a label that keeps its name, and never applies a blocked
 * rename (both names exist): those stay in the report for a person. A rename sets the new name,
 * colour and description at once, so a recomputed plan shows a done rename as unchanged and a
 * rerun after a failure sends only what is left.
 */
import type { Label } from './labels.ts';
import type { SyncPlan } from './sync.ts';

/** One call to GitHub's labels API. */
export interface LabelCall {
  readonly method: 'PATCH' | 'POST';
  readonly path: string;
  readonly body: Readonly<Record<string, string>>;
  /** What it does, for the log. */
  readonly about: string;
}

/** The calls, in order: every rename, then every create. */
export function applyCalls(plan: SyncPlan, wanted: readonly Label[], repo: string): LabelCall[] {
  const byName = new Map(wanted.map((label) => [label.name, label]));
  const target = (name: string): Label => {
    const label = byName.get(name);
    if (label === undefined) throw new Error(`"${name}" is in the plan but not in the labels file`);
    return label;
  };
  const renames = plan.rename.map((change): LabelCall => {
    const label = target(change.name);
    const from = change.from ?? '';
    return {
      method: 'PATCH',
      path: `repos/${repo}/labels/${encodeURIComponent(from)}`,
      body: { new_name: label.name, color: label.colour, description: label.description },
      about: `rename "${from}" → "${label.name}"`,
    };
  });
  const creates = plan.create.map((change): LabelCall => {
    const label = target(change.name);
    return {
      method: 'POST',
      path: `repos/${repo}/labels`,
      body: { name: label.name, color: label.colour, description: label.description },
      about: `create "${label.name}"`,
    };
  });
  return [...renames, ...creates];
}

export interface ApplyResult {
  readonly done: readonly LabelCall[];
  /** The call that failed, and why; the calls after it were not sent. */
  readonly failed?: { readonly call: LabelCall; readonly error: string };
}

/** Sends the calls in order and stops at the first that fails. */
export function sendInOrder(
  calls: readonly LabelCall[],
  send: (call: LabelCall) => void
): ApplyResult {
  const done: LabelCall[] = [];
  for (const call of calls) {
    try {
      send(call);
    } catch (error) {
      return {
        done,
        failed: { call, error: error instanceof Error ? error.message : String(error) },
      };
    }
    done.push(call);
  }
  return { done };
}

/** One line per call, as `gh api` would send it. */
export const renderCall = (call: LabelCall): string =>
  `${call.method} ${call.path} ${JSON.stringify(call.body)}`;

/** What an apply did, for the terminal: what was sent, and where it stopped. */
export function renderApply(result: ApplyResult, total: number): string {
  const lines = [
    `Sent ${result.done.length} of ${total} calls.`,
    ...result.done.map((call) => `  done: ${call.about}`),
  ];
  if (result.failed === undefined) return lines.join('\n');
  return [
    ...lines,
    `  FAILED: ${result.failed.call.about}: ${result.failed.error}`,
    'Stopped there. Run it again: the plan is recomputed, so it sends only what is left.',
  ].join('\n');
}
