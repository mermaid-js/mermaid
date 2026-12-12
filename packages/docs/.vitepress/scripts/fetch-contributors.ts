/* eslint-disable no-console */
// Adapted from https://github.dev/vitest-dev/vitest/blob/991ff33ab717caee85ef6cbe1c16dc514186b4cc/scripts/update-contributors.ts#L6

import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { teamMembers } from '../teamMembers.js';

const pathContributors = new URL('../contributor-names.json', import.meta.url);

async function fetchContributors() {
  const names = new Set<string>();
  for (let page = 1; ; page++) {
    const response = await fetch(
      `https://api.github.com/repos/mermaid-js/mermaid/contributors?per_page=100&page=${page}`
    );
    if (!response.ok) {
      throw new Error(`GitHub contributors page ${page} returned ${response.status}`);
    }
    const data: { login: string }[] = await response.json();
    for (const { login } of data) {
      if (!login.includes('[bot]')) {
        names.add(login);
      }
    }
    if (data.length < 100) {
      return [...names];
    }
  }
}

async function generate() {
  const team = teamMembers.map((member) => member.github);
  if (existsSync(pathContributors)) {
    // Refresh the old team-only development cache once.
    const cached: string[] = JSON.parse(await readFile(pathContributors, 'utf8'));
    if (cached.some((name) => !team.includes(name))) {
      return;
    }
  }

  let names: string[];
  try {
    names = await fetchContributors();
  } catch (error) {
    if (process.env.CI) {
      throw error;
    }
    console.warn(
      'Could not load GitHub contributors. Using the team for local development.',
      error
    );
    names = team;
  }
  await writeFile(pathContributors, JSON.stringify(names, null, 2) + '\n', 'utf8');
}

void generate();
