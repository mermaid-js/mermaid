/**
 * The GitHub calls of the label workflows, through the gh CLI that every runner has. They read
 * GH_TOKEN and REPO (owner/name) from the environment. Node runs the workflow scripts as they are
 * (type stripping), so nothing here may import a package.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

export function repo(): string {
  const name = process.env.REPO ?? '';
  if (!/^[\w.-]+\/[\w.-]+$/.test(name)) throw new Error('Set REPO to owner/name.');
  return name;
}

/** `gh api <args>`, with `body` as the JSON request body; the parsed response. */
export function api(args: readonly string[], body?: unknown): unknown {
  const input = body === undefined ? undefined : JSON.stringify(body);
  const extra = input === undefined ? [] : ['--input', '-'];
  const out = execFileSync('gh', ['api', ...args, ...extra], {
    encoding: 'utf8',
    input,
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.trim() === '' ? undefined : JSON.parse(out);
}

const labelPath = (name: string): string => encodeURIComponent(name);

export function addLabels(number: number, labels: readonly string[]): void {
  if (labels.length > 0) api(['-X', 'POST', `repos/${repo()}/issues/${number}/labels`], { labels });
}

export function removeLabel(number: number, label: string): void {
  api(['-X', 'DELETE', `repos/${repo()}/issues/${number}/labels/${labelPath(label)}`]);
}

/** Appends Markdown to the job summary, or prints it outside Actions. */
export function summary(markdown: string): void {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${markdown}\n`);
  else process.stdout.write(`${markdown}\n`);
}

/** An open issue, with when each of its labels was last added. */
export interface OpenIssue {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly type: string | null;
  readonly labels: readonly string[];
  /** Label name → ISO time it was last added. */
  readonly labeledAt: Readonly<Record<string, string>>;
}

interface IssueNode {
  number: number;
  title: string;
  url: string;
  issueType: { name: string } | null;
  labels: { nodes: { name: string }[] };
  timelineItems: { nodes: ({ createdAt: string; label: { name: string } | null } | null)[] };
}
interface IssuesPage {
  data: {
    repository: {
      issues: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: IssueNode[] };
    };
  };
}

const ISSUES_QUERY = `query($owner: String!, $name: String!, $labels: [String!], $after: String) {
  repository(owner: $owner, name: $name) {
    issues(states: OPEN, labels: $labels, first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title url
        issueType { name }
        labels(first: 50) { nodes { name } }
        timelineItems(itemTypes: [LABELED_EVENT], last: 50) {
          nodes { ... on LabeledEvent { createdAt label { name } } }
        }
      }
    }
  }
}`;

/** Label name → when it was last added. The timeline is oldest first, so later events win. */
const lastLabeled = (node: IssueNode): Record<string, string> =>
  Object.fromEntries(
    node.timelineItems.nodes.flatMap((event) =>
      event?.label ? [[event.label.name, event.createdAt] as const] : []
    )
  );

function toOpenIssue(node: IssueNode): OpenIssue {
  const labeledAt = lastLabeled(node);
  return {
    number: node.number,
    title: node.title,
    url: node.url,
    type: node.issueType?.name ?? null,
    labels: node.labels.nodes.map((l) => l.name),
    labeledAt,
  };
}

/** Every open issue, or every open issue with one of `labels`. */
export function openIssues(labels?: readonly string[]): OpenIssue[] {
  const [owner = '', name = ''] = repo().split('/');
  const issues: OpenIssue[] = [];
  let after: string | null = null;
  do {
    const page = issuesPage(owner, name, labels ?? [], after);
    issues.push(...page.nodes.map(toOpenIssue));
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after !== null);
  return issues;
}

function issuesPage(
  owner: string,
  name: string,
  labels: readonly string[],
  after: string | null
): IssuesPage['data']['repository']['issues'] {
  const args = [
    'graphql',
    '-f',
    `query=${ISSUES_QUERY}`,
    '-f',
    `owner=${owner}`,
    '-f',
    `name=${name}`,
  ];
  for (const label of labels) args.push('-f', `labels[]=${label}`);
  if (after !== null) args.push('-f', `after=${after}`);
  return (api(args) as IssuesPage).data.repository.issues;
}
