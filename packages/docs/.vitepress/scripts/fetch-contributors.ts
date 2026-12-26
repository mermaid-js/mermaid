// Adapted from https://github.dev/vitest-dev/vitest/blob/991ff33ab717caee85ef6cbe1c16dc514186b4cc/scripts/update-contributors.ts#L6

import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { teamMembers } from '../teamMembers.js';

const pathContributors = new URL('../contributor-names.json', import.meta.url);

function isContributor(value: unknown): value is { login: string; contributions: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'login' in value &&
    typeof value.login === 'string' &&
    'contributions' in value &&
    typeof value.contributions === 'number'
  );
}

const token = process.env.GITHUB_TOKEN;

async function fetchContributors() {
  const commits = new Map<string, number>();
  for (let page = 1; ; page++) {
    const response = await fetch(
      `https://api.github.com/repos/mermaid-js/mermaid/contributors?per_page=100&page=${page}`,
      // A token raises GitHub's rate limit from 60 requests an hour for each address.
      { headers: token ? { Authorization: `Bearer ${token}` } : {} }
    );
    if (!response.ok) {
      throw new Error(`GitHub contributors page ${page} returned ${response.status}`);
    }
    const data: unknown = await response.json();
    if (!Array.isArray(data) || !data.every(isContributor)) {
      throw new Error(`Invalid contributor data on GitHub page ${page}`);
    }
    for (const { login, contributions } of data) {
      if (!login.includes('[bot]')) {
        commits.set(login, contributions);
      }
    }
    if (data.length < 100) {
      // Keep the names-only cache in descending order of all-time GitHub commits.
      return [...commits].sort((a, b) => b[1] - a[1]).map(([login]) => login);
    }
  }
}

async function generate() {
  const team = teamMembers.map((member) => member.github);
  if (existsSync(pathContributors)) {
    // Refresh the old team-only development cache once.
    const cached: unknown = JSON.parse(await readFile(pathContributors, 'utf8'));
    if (
      Array.isArray(cached) &&
      cached.every((name): name is string => typeof name === 'string') &&
      cached.some((name) => !team.includes(name))
    ) {
      return;
    }
  }

  let names: string[];
  try {
    names = await fetchContributors();
  } catch (error) {
    // A build that cannot do without the list fails in CI. A build that sets
    // DOCS_CONTRIBUTORS_OPTIONAL, such as the live editor's deploy, lists the team instead.
    if (process.env.CI && !process.env.DOCS_CONTRIBUTORS_OPTIONAL) {
      throw error;
    }
    console.warn('Could not load GitHub contributors. Using the team only.', error);
    names = team;
  }
  await writeFile(pathContributors, JSON.stringify(names, null, 2) + '\n', 'utf8');
}

void generate();
