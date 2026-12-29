import { describe, expect, it } from 'vitest';
import { npmRenderConfig } from './compare-model.ts';
import {
  buildExplorerUrl,
  imageLabelsHelp,
  isSaveKey,
  isViewerTab,
  renderConfig,
  VIEWER_TABS,
} from './settings.ts';

describe('viewer tabs', () => {
  it('exposes Diagram, Editor, Profile, Compare and ASCII in order', () => {
    expect(VIEWER_TABS).toEqual(['diagram', 'editor', 'profile', 'compare', 'ascii']);
    expect(isViewerTab('ascii')).toBe(true);
    expect(isViewerTab('editor')).toBe(true);
    expect(isViewerTab('code')).toBe(false);
  });
});

describe('buildExplorerUrl', () => {
  it('updates path, file, temp and optionally clears tab while keeping other params', () => {
    const base = 'http://localhost:9000/dev/?path=a&file=a/one.mmd&tab=compare&theme=classic-dark';
    expect(buildExplorerUrl(base, { dir: 'a', file: '', temp: true, clearTab: true }).search).toBe(
      '?theme=classic-dark&path=a&temp=1'
    );
    expect(buildExplorerUrl(base, { dir: 'b', file: 'b/two.mmd', temp: false }).search).toBe(
      '?tab=compare&theme=classic-dark&path=b&file=b%2Ftwo.mmd'
    );
    expect(buildExplorerUrl(base, { dir: '', file: '', temp: false }).search).toBe(
      '?tab=compare&theme=classic-dark'
    );
  });
});

describe('isSaveKey', () => {
  it('matches Cmd/Ctrl+S without Alt or Shift', () => {
    expect(
      isSaveKey({ metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, key: 's' })
    ).toBe(true);
    expect(
      isSaveKey({ metaKey: false, ctrlKey: true, altKey: false, shiftKey: false, key: 'S' })
    ).toBe(true);
    expect(
      isSaveKey({ metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, key: 's' })
    ).toBe(false);
    expect(
      isSaveKey({ metaKey: true, ctrlKey: false, altKey: true, shiftKey: false, key: 's' })
    ).toBe(false);
    expect(
      isSaveKey({ metaKey: true, ctrlKey: false, altKey: false, shiftKey: true, key: 's' })
    ).toBe(false);
    expect(
      isSaveKey({ metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, key: 'a' })
    ).toBe(false);
  });
});

describe('imageLabelsHelp', () => {
  it('explains how to preview SVG images when HTML labels are on by default or explicitly', () => {
    const hint = 'SVG images need HTML labels off. Check for overrides in front matter.';
    expect(imageLabelsHelp({ imageLabels: 'on' })).toBe(hint);
    expect(imageLabelsHelp({ imageLabels: 'on', htmlLabels: 'on' })).toBe(hint);
  });

  it('omits the hint when HTML labels are off or image labels are not enabled', () => {
    expect(imageLabelsHelp({ imageLabels: 'on', htmlLabels: 'off' })).toBeUndefined();
    expect(imageLabelsHelp({ imageLabels: 'off' })).toBeUndefined();
    expect(imageLabelsHelp({})).toBeUndefined();
  });
});

describe('htmlLabels render config', () => {
  it('omits htmlLabels when unset so front matter and plugin defaults win', () => {
    const dev = renderConfig({});
    expect(dev).not.toHaveProperty('html');
    expect(dev).not.toHaveProperty('htmlLabels');

    const npm = npmRenderConfig({}, false);
    expect(npm).not.toHaveProperty('htmlLabels');
  });

  it('maps on and off to both v13 dev and published mermaid configs', () => {
    expect(renderConfig({ htmlLabels: 'on' })).toMatchObject({ html: { labels: true } });
    expect(renderConfig({ htmlLabels: 'off' })).toMatchObject({ html: { labels: false } });

    expect(npmRenderConfig({ htmlLabels: 'on' }, false)).toMatchObject({ htmlLabels: true });
    expect(npmRenderConfig({ htmlLabels: 'off' }, false)).toMatchObject({ htmlLabels: false });
  });

  it('maps imageLabels on and off to v13 dev renderConfig', () => {
    expect(renderConfig({})).not.toHaveProperty('imageLabels');
    expect(renderConfig({ imageLabels: 'on' })).toMatchObject({ imageLabels: true });
    expect(renderConfig({ imageLabels: 'off' })).toMatchObject({ imageLabels: false });
  });
});
