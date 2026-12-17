/**
 * Content-aware diff checks and Argos commit-status matching for `visual-scope` (D944).
 * Pure and dependency-free so unit tests cover every branch directly.
 */

/** Dependency keys whose version changes can alter Chromium snapshot output. */
const BROWSER_DEP_PATTERN = /^(?:(?:@playwright|@argos-ci|@fontsource(?:-variable)?)\/.+|esbuild)$/;

const DEP_SECTIONS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function collectSectionDeps(
  group: Record<string, unknown>,
  section: string,
  deps: Record<string, string>
): void {
  for (const [name, version] of Object.entries(group)) {
    if (!BROWSER_DEP_PATTERN.test(name)) continue;
    deps[`${section}:${name}`] = typeof version === 'string' ? version : JSON.stringify(version);
  }
}

function readBrowserDeps(raw: string): Record<string, string> | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed)) return undefined;
  const deps: Record<string, string> = {};
  for (const section of DEP_SECTIONS) {
    const group = parsed[section];
    if (isRecord(group)) collectSectionDeps(group, section, deps);
  }
  return deps;
}

/**
 * Whether any browser-rendering or screenshot-harness dependency in a `package.json` changed
 * between `baseJson` and `headJson`. Fail-safe: invalid JSON returns `true`.
 */
export function browserDepChanged(baseJson: string, headJson: string): boolean {
  const base = readBrowserDeps(baseJson);
  const head = readBrowserDeps(headJson);
  if (base === undefined || head === undefined) return true;
  const keys = new Set([...Object.keys(base), ...Object.keys(head)]);
  for (const key of keys) {
    if (base[key] !== head[key]) return true;
  }
  return false;
}

const JOB_HEADER = /^ {2}[a-zA-Z_][a-zA-Z0-9_-]*:(?:\s+#.*|\s*)$/;
const VISUAL_JOB_HEADER = /^ {2}visual:(?:\s+#.*|\s*)$/;
const TOP_LEVEL_KEY = /^[a-zA-Z_][a-zA-Z0-9_-]*:/;
const TOP_LEVEL_ENV = /^env:(?:\s+#.*|\s*)$/;

function trimTrailingTrivia(lines: readonly string[]): string {
  let end = lines.length;
  while (end > 0) {
    const trimmed = lines[end - 1]!.trim();
    if (trimmed === '' || trimmed.startsWith('#')) end -= 1;
    else break;
  }
  return lines.slice(0, end).join('\n');
}

function extractBlock(
  lines: readonly string[],
  startMatch: RegExp,
  stopMatch: RegExp
): string | undefined {
  const start = lines.findIndex((line) => startMatch.test(line));
  if (start === -1) return undefined;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (stopMatch.test(lines[i]!)) {
      end = i;
      break;
    }
  }
  return trimTrailingTrivia(lines.slice(start, end));
}

/**
 * Extracts the `visual:` job block (and any workflow-level `env:` block) from `ci.yml`.
 * Returns `undefined` when no `visual:` job is found.
 */
export function extractVisualJobSection(yaml: string): string | undefined {
  const lines = yaml.replaceAll('\r\n', '\n').split('\n');
  const job = extractBlock(lines, VISUAL_JOB_HEADER, JOB_HEADER);
  if (job === undefined) return undefined;
  const env = extractBlock(lines, TOP_LEVEL_ENV, TOP_LEVEL_KEY);
  return env === undefined ? job : `${env}\n---\n${job}`;
}

/**
 * Whether the `visual:` job (or top-level `env:`) in `.github/workflows/ci.yml` changed between
 * `baseYaml` and `headYaml`. Fail-safe: returns `true` when either side lacks a `visual:` job.
 */
export function visualJobChanged(baseYaml: string, headYaml: string): boolean {
  const base = extractVisualJobSection(baseYaml);
  const head = extractVisualJobSection(headYaml);
  if (base === undefined || head === undefined) return true;
  return base !== head;
}

export interface CommitStatus {
  readonly context?: string;
  readonly state?: string;
  readonly description?: string | null;
}

const isSkippedStatus = (description: string | null | undefined): boolean =>
  typeof description === 'string' && /skip/i.test(description);

/**
 * Whether a commit's GitHub combined status contains a completed, non-skipped Argos build for
 * `context` with a state in `allowedStates`.
 */
export function isCompletedArgosStatus(
  statuses: readonly CommitStatus[],
  context: string,
  allowedStates: readonly string[]
): boolean {
  return statuses.some(
    (status) =>
      status.context === context &&
      status.state !== undefined &&
      allowedStates.includes(status.state) &&
      !isSkippedStatus(status.description)
  );
}
