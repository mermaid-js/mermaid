import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { keepVettedFiles } from './review-pr-kept.ts';
import { BOT } from './review-pr.ts';
import {
  keepVetted,
  readVetting,
  stopPlan,
  undo,
  vettedComments,
  type StopInput,
} from './review-pr-vetting.ts';

const SHA = 'a'.repeat(40);
const result = (outcome: string, causes: string[] = [], headSha = SHA) => ({
  results: [
    { number: 7, outcome, causes, findings: [{ evidence: 'SECRET' }], record: { headSha } },
  ],
});

describe('readVetting', () => {
  it('takes the outcome of the pull request at the reviewed commit', () => {
    expect(readVetting(result('vetted'), 7, SHA)).toEqual({ outcome: 'vetted', pathsOnly: false });
    expect(readVetting(result('blocked', ['agent-wording']), 7, SHA).outcome).toBe('blocked');
  });

  it('says when nothing but the changed files stopped it', () => {
    expect(readVetting(result('needs-human', ['sensitive-path']), 7, SHA).pathsOnly).toBe(true);
    const mixed = result('needs-human', ['hidden-text', 'sensitive-path']);
    expect(readVetting(mixed, 7, SHA).pathsOnly).toBe(false);
  });

  it('calls a result for another commit stale', () => {
    expect(readVetting(result('vetted', [], 'b'.repeat(40)), 7, SHA).outcome).toBe('stale');
  });

  it.each([[result('error')], [result('safe')], [{ results: [] }], [{}], ['vetted'], [undefined]])(
    'throws on %j, and never with text from the pull request',
    (output) => {
      expect(() => readVetting(output, 7, SHA)).toThrow(/^The vetter (gave no|could not)/);
    }
  );
});

describe('vettedComments and keepVetted', () => {
  const check = { results: [{ number: 7, ok: true, comments: ['1', 'r2', 'v3'], withheld: 1 }] };

  it('keeps the comments the vetter read, by kind', () => {
    const vetted = vettedComments(check, 7)!;
    const items = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(keepVetted(items, vetted, '')).toEqual([{ id: 1 }]);
    expect(keepVetted(items, vetted, 'r')).toEqual([{ id: 2 }]);
  });

  it('keeps a review without text, which the vetter does not list', () => {
    const reviews = [
      { id: 3, body: 'x' },
      { id: 4, body: '' },
      { id: 5, body: 'new' },
    ];
    expect(keepVetted(reviews, vettedComments(check, 7)!, 'v').map((r) => r.id)).toEqual([3, 4]);
  });

  it('clears nothing of an item that changed, was not vetted or is missing', () => {
    expect(vettedComments({ results: [{ number: 7, ok: false, reason: 'changed' }] }, 7)).toBe(
      undefined
    );
    expect(vettedComments(check, 8)).toBe(undefined);
    expect(vettedComments(undefined, 7)).toBe(undefined);
  });
});

describe('keepVettedFiles', () => {
  function folder(): { dir: string; file: (name: string, value: unknown) => string } {
    const dir = mkdtempSync(join(tmpdir(), 'review-pr-'));
    const file = (name: string, value: unknown): string => {
      writeFileSync(join(dir, name), JSON.stringify(value));
      return join(dir, name);
    };
    return { dir, file };
  }
  const read = (dir: string, name: string): unknown =>
    JSON.parse(readFileSync(join(dir, name), 'utf8'));

  it('drops unvetted comments and withholds an issue that was not cleared', () => {
    const { dir, file } = folder();
    file('comments.json', [{ id: 1 }, { id: 9 }]);
    file('review-comments.json', [{ id: 2 }]);
    file('reviews.json', [{ id: 3, body: 'x' }]);
    file('issue-10.json', { title: 'ok' });
    file('issue-10-comments.json', [{ id: 5 }, { id: 6 }]);
    file('issue-11.json', { title: 'not cleared' });
    file('issue-11-comments.json', [{ id: 7 }]);
    const check = file('c.json', {
      results: [{ number: 7, ok: true, comments: ['1', 'r2', 'v3'] }],
    });
    const issuesCheck = file('i.json', {
      results: [
        { number: 10, ok: true, comments: ['5'] },
        { number: 11, ok: false, reason: 'the outcome was needs-human' },
      ],
    });
    const outcome = keepVettedFiles({ dir, pr: 7, check, issuesCheck });
    expect(outcome.log).toBe('Withheld 2 comments and 1 linked issues the vetter did not clear.');
    expect(read(dir, 'comments.json')).toEqual([{ id: 1 }]);
    expect(read(dir, 'issue-10-comments.json')).toEqual([{ id: 5 }]);
    expect(readdirSync(dir).filter((name) => name.startsWith('issue-11'))).toEqual([
      'issue-11.txt',
    ]);
  });

  it('withholds every linked issue when their check is missing', () => {
    const { dir, file } = folder();
    for (const name of ['comments.json', 'review-comments.json', 'reviews.json']) file(name, []);
    file('issue-10.json', {});
    const check = file('c.json', { results: [{ number: 7, ok: true, comments: [] }] });
    keepVettedFiles({ dir, pr: 7, check, issuesCheck: join(dir, 'none.json') });
    expect(readdirSync(dir)).toContain('issue-10.txt');
    expect(readdirSync(dir)).not.toContain('issue-10.json');
  });

  it('fails when the pull request changed after it was vetted', () => {
    const { dir, file } = folder();
    const check = file('c.json', { results: [{ number: 7, ok: false, reason: 'changed' }] });
    expect(() => keepVettedFiles({ dir, pr: 7, check, issuesCheck: '' })).toThrow(
      'changed after it was vetted'
    );
  });
});

describe('stopPlan', () => {
  const input: StopInput = {
    outcome: 'needs-human',
    pathsOnly: false,
    sha: SHA,
    maintainers: ['maint', 'other'],
    comments: [],
    draft: false,
  };

  it('labels a pull request for a person, without making it a draft', () => {
    const plan = stopPlan(input);
    expect(plan).toMatchObject({ label: 'vetting: needs human', toDraft: false });
    expect(plan.comment).toContain(`<!-- review-pr-vetting sha=${SHA} outcome=needs-human -->`);
    expect(plan.comment).toContain('not a verdict');
    expect(plan.comment).toContain('@maint @other');
  });

  it('says that nothing suspicious was found when only the files stopped it', () => {
    expect(stopPlan({ ...input, pathsOnly: true }).comment).toContain(
      'Nothing suspicious was found'
    );
  });

  it('blocks an attack: the label, and a draft', () => {
    const plan = stopPlan({ ...input, outcome: 'blocked' });
    expect(plan).toMatchObject({ label: 'vetting: blocked', toDraft: true });
    expect(stopPlan({ ...input, outcome: 'blocked', draft: true }).toDraft).toBe(false);
  });

  it('comments once per commit and outcome, and only counts its own comment', () => {
    const body = stopPlan(input).comment!;
    expect(stopPlan({ ...input, comments: [{ author: BOT, body }] }).comment).toBe(undefined);
    expect(stopPlan({ ...input, comments: [{ author: 'someone', body }] }).comment).toBe(body);
    const other = stopPlan({ ...input, sha: 'b'.repeat(40), comments: [{ author: BOT, body }] });
    expect(other.comment).toBeDefined();
  });

  it('leaves no gap when there is nobody to mention', () => {
    expect(stopPlan({ ...input, maintainers: [] }).comment).not.toMatch(/ {2}| \./);
  });
});

describe('undo', () => {
  const change = {
    actor: 'someone',
    action: 'labeled',
    label: 'vetting: blocked',
    maintainers: ['Maint'],
  } as const;

  it('undoes a change by anyone who is not a maintainer', () => {
    expect(undo(change)).toBe('remove');
    expect(undo({ ...change, action: 'unlabeled' })).toBe('add');
    expect(undo({ ...change, label: 'vetting: needs human' })).toBe('remove');
    expect(undo({ ...change, maintainers: [] })).toBe('remove');
  });

  it('lets a maintainer change them, and anyone change other labels', () => {
    expect(undo({ ...change, actor: 'maint' })).toBe(undefined);
    expect(undo({ ...change, label: 'needs: decision' })).toBe(undefined);
  });
});
