/**
 * The issue reads of the label workflows (D954): open issues, or one issue, with the time each of
 * their labels was last added. A label's addition may lie further back than the first page of the
 * timeline; then the older pages are read until every current label has its time.
 */
import { api, repo } from './github.ts';
import { lastLabeled, missingLabels, withOlder, type LabeledEvent } from './timeline.ts';

/** An issue, with when each of its labels was last added. */
export interface IssueRecord {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly state: string;
  readonly type: string | null;
  readonly labels: readonly string[];
  /** Label name → ISO time it was last added. A label added before the timeline began has none. */
  readonly labeledAt: Readonly<Record<string, string>>;
}

interface TimelinePage {
  pageInfo: { hasPreviousPage: boolean; startCursor: string | null };
  nodes: (LabeledEvent | null)[];
}
interface IssueNode {
  number: number;
  title: string;
  url: string;
  state: string;
  issueType: { name: string } | null;
  labels: { nodes: { name: string }[] };
  timelineItems: TimelinePage;
}
interface Page<T> {
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: T[];
}

const TIMELINE = `pageInfo { hasPreviousPage startCursor }
  nodes { ... on LabeledEvent { createdAt label { name } } }`;
const ISSUE_FIELDS = `number title url state
  issueType { name }
  labels(first: 50) { nodes { name } }
  timelineItems(itemTypes: [LABELED_EVENT], last: 50) { ${TIMELINE} }`;

const ISSUES_QUERY = `query($owner: String!, $name: String!, $labels: [String!], $after: String) {
  repository(owner: $owner, name: $name) {
    issues(states: OPEN, labels: $labels, first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { ${ISSUE_FIELDS} }
    }
  }
}`;
const ISSUE_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { issue(number: $number) { ${ISSUE_FIELDS} } }
}`;
const OLDER_QUERY = `query($owner: String!, $name: String!, $number: Int!, $before: String!) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) {
      timelineItems(itemTypes: [LABELED_EVENT], last: 100, before: $before) { ${TIMELINE} }
    }
  }
}`;

function graphql(query: string, fields: readonly string[]): unknown {
  const [owner = '', name = ''] = repo().split('/');
  const args = ['graphql', '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `name=${name}`];
  for (const field of fields) args.push(field.startsWith('number=') ? '-F' : '-f', field);
  return (api(args) as { data: { repository: unknown } }).data.repository;
}

const REPLIES_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) {
      author { login }
      comments(last: 100) { nodes { author { login } createdAt } }
    }
  }
}`;

/** Who opened an issue, and its last 100 comments: who wrote each, and when. */
export interface Replies {
  readonly author: string | null;
  readonly comments: readonly { readonly author: string | null; readonly createdAt: string }[];
}

interface RepliesNode {
  author: { login: string } | null;
  comments: { nodes: { author: { login: string } | null; createdAt: string }[] };
}

/** The issue's author and recent comments, for telling whether the author has answered. */
export function readReplies(number: number): Replies {
  const node = (graphql(REPLIES_QUERY, [`number=${number}`]) as { issue: RepliesNode }).issue;
  return {
    author: node.author?.login ?? null,
    comments: node.comments.nodes.map((c) => ({
      author: c.author?.login ?? null,
      createdAt: c.createdAt,
    })),
  };
}

/** Reads older timeline pages while a current label has no time and older pages exist. */
function completeTimeline(node: IssueNode, labels: readonly string[]): Record<string, string> {
  let labeledAt = lastLabeled(node.timelineItems.nodes);
  let page = node.timelineItems;
  while (missingLabels(labels, labeledAt).length > 0 && page.pageInfo.hasPreviousPage) {
    const fields = [`number=${node.number}`, `before=${page.pageInfo.startCursor ?? ''}`];
    page = (graphql(OLDER_QUERY, fields) as { issue: { timelineItems: TimelinePage } }).issue
      .timelineItems;
    labeledAt = withOlder(labeledAt, page.nodes);
  }
  return labeledAt;
}

function toRecord(node: IssueNode): IssueRecord {
  const labels = node.labels.nodes.map((l) => l.name);
  return {
    number: node.number,
    title: node.title,
    url: node.url,
    state: node.state.toLowerCase(),
    type: node.issueType?.name ?? null,
    labels,
    labeledAt: completeTimeline(node, labels),
  };
}

/** Every open issue, or every open issue with one of `labels`. */
export function openIssues(labels: readonly string[] = []): IssueRecord[] {
  const issues: IssueRecord[] = [];
  let after: string | null = null;
  do {
    const fields = [...labels.map((label) => `labels[]=${label}`)];
    if (after !== null) fields.push(`after=${after}`);
    const page = (graphql(ISSUES_QUERY, fields) as { issues: Page<IssueNode> }).issues;
    issues.push(...page.nodes.map(toRecord));
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after !== null);
  return issues;
}

/** One issue as it is now. */
export const readIssue = (number: number): IssueRecord =>
  toRecord((graphql(ISSUE_QUERY, [`number=${number}`]) as { issue: IssueNode }).issue);
