import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  expandLabels,
  familyLimits,
  labelsFileProblems,
  loadLabelsFile,
  readPackages,
  ROOT,
  type LabelsFile,
  type Packages,
} from './labels.ts';
import { LIMITS } from './limit.ts';
import { labelReferences, liveSwitches, referencedLabels, workflowTexts } from './references.ts';

const file = loadLabelsFile();
const packages = readPackages();
const labels = expandLabels(file, packages);
const names = new Set([...labels.map((l) => l.name), ...Object.keys(file.kept)]);

describe('the labels file (D954)', () => {
  it('has no problems against the packages in this checkout', () => {
    expect(labelsFileProblems(file, packages)).toEqual([]);
  });

  it('gives every diagram, plugin and layout package a label', () => {
    for (const id of packages.diagrams) expect(names).toContain(`diagram: ${id}`);
    expect(names).toContain('diagram: swimlane');
    expect(names).toContain('plugin: autoload');
    expect(names).toContain('plugin: layout-elk');
    expect(labels.find((l) => l.name === 'diagram: flowchart')?.paths).toEqual([
      'packages/diagram-flowchart/**',
    ]);
  });

  it('fails when a listed keyword leaves the manifests', () => {
    const without: Packages = { ...packages, types: new Map([['flowchart', ['flowchart-v2']]]) };
    expect(labelsFileProblems(file, without)).toEqual([
      'keyword "swimlane" is in no diagram package\'s mermaid.types any more',
    ]);
  });

  it('reports a description GitHub would refuse, a family without several, and a broken rename', () => {
    const broken: LabelsFile = {
      families: {
        x: {
          colour: 'abcdef',
          owner: 'o',
          limit: 4,
          labels: { a: { description: 'd'.repeat(100) } },
        },
      },
      kept: {},
      renamed: { 'Old: A': 'x: b' },
    };
    expect(labelsFileProblems(broken, packages)).toEqual([
      '"x: a": the description is 111 characters; GitHub takes 100',
      'family "x" has a limit but no "x: several" label',
      'rename "Old: A" → "x: b": "x: b" is not a label',
    ]);
  });

  describe('reports a file it cannot read as its own problems, not a TypeError', () => {
    const sound = (): Record<string, unknown> => ({
      families: { x: { colour: 'abcdef', owner: 'o', labels: { a: { description: 'A' } } } },
      kept: { K: { colour: 'abcdef' } },
      renamed: {},
    });
    const problems = (change: (f: Record<string, unknown>) => void) => {
      const f = sound();
      change(f);
      return labelsFileProblems(f as unknown as LabelsFile, packages);
    };

    it('is quiet on a sound file', () => {
      expect(problems(() => undefined)).toEqual([]);
    });

    it('two renames onto one label', () => {
      expect(problems((f) => (f.renamed = { 'Old: A': 'x: a', 'Older: A': 'x: a' }))).toEqual([
        'renames "Old: A" and "Older: A" both go to "x: a"',
      ]);
    });

    it('an unquoted colour, in a family or on a kept label', () => {
      expect(problems((f) => (f.families = { x: { colour: 123456, labels: {} } }))).toEqual([
        'family "x": colour 123456 is not a string; quote it',
      ]);
      expect(problems((f) => (f.kept = { K: { colour: 123456 } }))).toEqual([
        '"K": colour 123456 is not a string; quote it',
      ]);
    });

    it('an empty kept entry or label body', () => {
      expect(problems((f) => (f.kept = { K: null }))).toEqual(['kept "K" is empty']);
      expect(
        problems((f) => (f.families = { x: { colour: 'abcdef', labels: { a: null, b: {} } } }))
      ).toEqual(['"x: a" is empty', '"x: b" is empty']);
    });

    it('a label with no description', () => {
      expect(
        problems((f) => (f.families = { x: { colour: 'abcdef', labels: { a: { owner: 'o' } } } }))
      ).toEqual(['"x: a" has no description']);
      expect(
        problems((f) => (f.families = { x: { colour: 'abcdef', generate: 'plugins' } }))
      ).toEqual(['family "x" generates labels but has no description']);
    });

    it('a missing section', () => {
      expect(problems((f) => (f.kept = null))).toEqual(['`kept:` is not a mapping']);
    });
  });

  it('has the same family limits as the limit workflow', () => {
    expect(new Map(familyLimits(file))).toEqual(new Map(LIMITS));
  });

  it('gives the path labeler globs that each match a file', () => {
    const empty = labels
      .flatMap((l) => l.paths.map((glob) => ({ name: l.name, glob })))
      .filter(
        ({ glob }) =>
          globSync(glob, { cwd: ROOT, exclude: (p) => p.includes('node_modules') }).length === 0
      );
    expect(empty).toEqual([]);
  });
});

describe('labels named in workflows, forms and docs (D954)', () => {
  const families = Object.keys(file.families);

  it('are all in the labels file', () => {
    const missing = [...referencedLabels(families)].flatMap(([path, refs]) =>
      refs.filter((name) => !names.has(name)).map((name) => `${path}: ${name}`)
    );
    expect(missing).toEqual([]);
  });

  it('switch from a label that is renamed to the one they use once LABELS_LIVE is on', () => {
    const switches = workflowTexts().flatMap(({ path, text }) =>
      liveSwitches(text).map((pair) => ({ path, ...pair }))
    );
    expect(switches.map((x) => x.path).sort()).toEqual([
      '.github/workflows/fallow-nightly.yml',
      '.github/workflows/fuzz-nightly.yml',
    ]);
    for (const { path, live, before } of switches) {
      expect(names, path).toContain(live);
      expect(file.renamed[before], path).toBe(live);
    }
  });

  it('are named by the file that reads them', () => {
    for (const l of labels.filter((x) => x.readBy !== undefined))
      expect(readFileSync(join(ROOT, l.readBy!), 'utf8'), l.readBy).toContain(`'${l.name}'`);
  });

  it('are found in gh flags, label arrays and quoted family names', () => {
    const text = [
      'gh issue list --label nightly-fallow --state open',
      'gh issue create --label \'ci: fuzz\' --label "$LABEL"',
      "gh label create 'ci: x' --color B60205",
      'labels: [\'Sponsored by MermaidChart\', "b"],',
      "const NAME = 'needs: info'; // and needs: unquoted is not a label",
      'jobs:\n  a:\n    needs: changes # not `needs: build`',
      'gh issue edit --add-label "..."',
    ].join('\n');
    expect(labelReferences(text, ['ci', 'needs']).sort()).toEqual(
      [
        'Sponsored by MermaidChart',
        'b',
        'ci: fuzz',
        'ci: x',
        'needs: info',
        'nightly-fallow',
      ].sort()
    );
    expect(labelReferences('Add `needs: info` by hand.', ['needs'], true)).toEqual(['needs: info']);
  });
});
