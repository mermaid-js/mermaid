/* eslint-disable no-console */
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'url';
import { teamMembers } from '../teamMembers.js';

const pathContributors = new URL('../contributor-names.json', import.meta.url);
const getAvatarPath = (name: string) =>
  new URL(`../../public/user-avatars/${name}.png`, import.meta.url);

async function download(url: string, fileName: URL) {
  if (existsSync(fileName)) {
    return;
  }
  console.log('downloading', url);
  try {
    const image = await fetch(url);
    await writeFile(fileName, Buffer.from(await image.arrayBuffer()));
  } catch (error) {
    console.error('failed to load', url, error);
    // Exit the build process if we are in CI
    if (process.env.CI) {
      throw error;
    }
  }
}

async function fetchAvatars() {
  await mkdir(fileURLToPath(new URL(getAvatarPath('none'))).replace('none.png', ''), {
    recursive: true,
  });

  const names: string[] = JSON.parse(await readFile(pathContributors, 'utf-8'));
  // GitHub may omit older maintainers from the contributors API.
  const team = teamMembers.map((member) => member.github);
  const contributors = [...new Set([...team, ...names])];

  const batchSize = 10;
  for (let i = 0; i < contributors.length; i += batchSize) {
    console.log(
      `Processing batch ${i / batchSize + 1} of ${Math.ceil(contributors.length / batchSize)}`
    );
    const batch = contributors.slice(i, i + batchSize);
    await Promise.allSettled(
      batch.map((name) => download(`https://github.com/${name}.png?size=100`, getAvatarPath(name)))
    );
  }
}

void fetchAvatars();
