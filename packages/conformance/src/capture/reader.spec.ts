import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { inputHash } from '../divergences.ts';
import { settingField } from './format.ts';
import { capturedV12, loadCapture, StaleCaptureError } from './reader.ts';

const dir = mkdtempSync(join(tmpdir(), 'captured-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const basic = { id: 'e2e/basic.mmd', source: 'pie\n"a" : 1' };
const broken = { id: 'e2e/broken.mmd', source: 'pie\n"a" 1' };
const bare = { id: 'e2e/bare.mmd', source: 'pie' };
writeFileSync(
  join(dir, 'pie.jsonl'),
  [
    { id: bare.id, hash: inputHash(bare.source) },
    { id: basic.id, hash: inputHash(basic.source), parse: { accepted: true, diagramType: 'pie' } },
    {
      id: broken.id,
      hash: inputHash(broken.source),
      parse: { accepted: false, error: 'Parsing failed' },
      [settingField('parse', { tz: 'UTC', now: '2026-11-05T12:00' })]: {
        accepted: true,
        diagramType: 'pie',
      },
    },
  ]
    .map((line) => JSON.stringify(line))
    .join('\n') + '\n'
);

describe('the capture reader', () => {
  const capture = loadCapture('pie', { dir });

  it("gives v12's verdict for a captured item", () => {
    expect(capture.get(basic, 'parse')).toEqual({ accepted: true, diagramType: 'pie' });
    expect(capture.get(broken, 'parse')).toEqual({ accepted: false, error: 'Parsing failed' });
  });

  it('fails on an id the capture lacks, and names the command', () => {
    expect(() => capture.get({ id: 'e2e/new.mmd', source: 'pie' }, 'parse')).toThrow(
      /no line for "e2e\/new\.mmd".*pnpm capture:v12 pie/
    );
  });

  it('fails when the source changed since it was captured, and names the command', () => {
    expect(() => capture.get({ id: basic.id, source: 'pie\n"a" : 2' }, 'parse')).toThrow(
      /"e2e\/basic\.mmd" was captured from another source.*pnpm capture:v12 pie/
    );
  });

  it('fails on a kind the line was not captured with, and names the command', () => {
    expect(() => capture.get(bare, 'parse')).toThrow(
      /"e2e\/bare\.mmd" has no "parse".*pnpm capture:v12 pie/
    );
  });

  it('gives the result captured under a setting (a clock, a time zone, a config)', () => {
    expect(capture.getAt(broken, 'parse', { now: '2026-11-05T12:00', tz: 'UTC' })).toEqual({
      accepted: true,
      diagramType: 'pie',
    });
  });

  it('fails on a setting the line was not captured under, and names the setting and command', () => {
    expect(() =>
      capture.getAt(broken, 'parse', { now: '2026-11-05T12:00', tz: 'America/Los_Angeles' })
    ).toThrow(
      /"e2e\/broken\.mmd" has no "parse@now=2026-11-05T12:00;tz=America\/Los_Angeles".*pnpm capture:v12 pie/
    );
  });

  it('fails on a type with no capture file, and names the command', () => {
    expect(() => loadCapture('venn', { dir })).toThrow(/pnpm capture:v12 venn/);
  });
});

describe('capturedV12', () => {
  const item = { id: 'e2e/modelled.mmd', source: 'bar\n"a" : 1' };
  writeFileSync(
    join(dir, 'bar.jsonl'),
    JSON.stringify({
      id: item.id,
      hash: inputHash(item.source),
      parse: { accepted: true, diagramType: 'bar' },
      model: { bar: { model: { slices: 1 } } },
    }) + '\n'
  );
  const capture = loadCapture('bar', { dir });

  it("gives v12's verdict and the adapter's model", () => {
    expect(capturedV12(capture, item, 'bar')).toEqual({
      accepted: true,
      diagramType: 'bar',
      model: { slices: 1 },
    });
  });

  it('fails as stale, naming the command, for an adapter the line has no model by', () => {
    expect(() => capturedV12(capture, item, 'other')).toThrow(StaleCaptureError);
    expect(() => capturedV12(capture, item, 'other')).toThrow(
      /"e2e\/modelled\.mmd" has no model by adapter "other".*pnpm capture:v12 bar/
    );
  });
});
