/**
 * What the label sync would do to make the repository match `.github/labels.yml` (D954). It only
 * plans and reports: nothing here writes to GitHub. Applying the plan, renames first, is a later
 * migration step that the maintainer starts by hand.
 */
import type { Label, LabelsFile } from './labels.ts';

/** A label as the REST API returns it. */
export interface RepoLabel {
  readonly name: string;
  readonly color: string;
  readonly description: string | null;
}

export interface Change {
  readonly name: string;
  /** For a rename: the name it has today. */
  readonly from?: string;
  /** What differs, for an update or a rename. */
  readonly details?: readonly string[];
}

export interface SyncPlan {
  readonly create: readonly Change[];
  readonly rename: readonly Change[];
  readonly update: readonly Change[];
  readonly remove: readonly Change[];
  readonly kept: readonly string[];
  readonly unchanged: number;
}

const key = (name: string): string => name.toLowerCase();

function differences(want: Label, have: RepoLabel): string[] {
  const details: string[] = [];
  if (key(have.color) !== want.colour) details.push(`colour ${have.color} → ${want.colour}`);
  if ((have.description ?? '') !== want.description) details.push('description');
  return details;
}

/** The changes that would make `repo` match the file. GitHub compares names without case. */
export function planSync(
  file: LabelsFile,
  wanted: readonly Label[],
  repo: readonly RepoLabel[]
): SyncPlan {
  const have = new Map(repo.map((l) => [key(l.name), l]));
  const renameTo = new Map(Object.entries(file.renamed).map(([from, to]) => [key(to), from]));
  const keptNames = new Set(Object.keys(file.kept).map(key));
  const claimed = new Set<string>();
  const plan = {
    create: [] as Change[],
    rename: [] as Change[],
    update: [] as Change[],
    unchanged: 0,
  };
  for (const want of wanted) {
    const current = have.get(key(want.name));
    const from = renameTo.get(key(want.name));
    const old = from === undefined ? undefined : have.get(key(from));
    if (current !== undefined) {
      claimed.add(key(want.name));
      const details = differences(want, current);
      if (details.length > 0) plan.update.push({ name: want.name, details });
      else plan.unchanged += 1;
    } else if (old !== undefined) {
      claimed.add(key(old.name));
      plan.rename.push({ name: want.name, from: old.name, details: differences(want, old) });
    } else plan.create.push({ name: want.name });
  }
  const remove = repo
    .filter((l) => !claimed.has(key(l.name)) && !keptNames.has(key(l.name)))
    .map((l) => ({ name: l.name }));
  const kept = repo.filter((l) => keptNames.has(key(l.name))).map((l) => l.name);
  return { ...plan, remove, kept };
}

const bullet = (change: Change): string => {
  const from = change.from === undefined ? '' : `\`${change.from}\` → `;
  const details = change.details?.length ? ` (${change.details.join(', ')})` : '';
  return `- ${from}\`${change.name}\`${details}`;
};

function section(title: string, changes: readonly Change[]): string[] {
  if (changes.length === 0) return [];
  return [`### ${title} (${changes.length})`, '', ...changes.map(bullet), ''];
}

/** The job summary: what the sync would do, and that it did none of it. */
export function renderReport(plan: SyncPlan, repo: string): string {
  return [
    `## Label sync for ${repo}: report only`,
    '',
    'This run changed nothing. It lists what making the repository match `.github/labels.yml` would take (D954).',
    '',
    `| Create | Rename | Update | Delete | Unchanged | Kept as they are |`,
    '| ---: | ---: | ---: | ---: | ---: | ---: |',
    `| ${plan.create.length} | ${plan.rename.length} | ${plan.update.length} | ${plan.remove.length} | ${plan.unchanged} | ${plan.kept.length} |`,
    '',
    ...section('Would rename', plan.rename),
    ...section('Would create', plan.create),
    ...section('Would update', plan.update),
    ...section('Would delete', plan.remove),
  ].join('\n');
}
