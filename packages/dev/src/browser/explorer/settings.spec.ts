import { describe, expect, it } from 'vitest';
import { npmRenderConfig } from './compare-model.ts';
import { isViewerTab, renderConfig, VIEWER_TABS } from './settings.ts';

describe('viewer tabs', () => {
  it('exposes Diagram, Editor, Profile and Compare in order', () => {
    expect(VIEWER_TABS).toEqual(['diagram', 'editor', 'profile', 'compare']);
    expect(isViewerTab('editor')).toBe(true);
    expect(isViewerTab('code')).toBe(false);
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
});
