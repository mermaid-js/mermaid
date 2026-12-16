import { describe, expect, it } from 'vitest';
import { liveEditorUrl } from './components/exampleGallery.js';
import { getPlausibleSettings, withoutLinkPayload } from './plausibleSettings.js';

describe('getPlausibleSettings', () => {
  it('reports mermaid.js.org to the self-hosted Plausible by default', () => {
    expect(getPlausibleSettings({})).toEqual({
      domain: 'mermaid.js.org',
      endpoint: 'https://p.mermaid.live/api/event',
    });
  });

  it('uses the docs hostname as the Plausible site', () => {
    expect(getPlausibleSettings({ DOCS_SITE_URL: 'https://mermaid.ai/open-source/' }).domain).toBe(
      'mermaid.ai'
    );
  });

  it('reads DOCS_PLAUSIBLE_DOMAIN over the docs hostname, ignoring an empty value', () => {
    const siteUrl = { DOCS_SITE_URL: 'https://mermaid.ai/open-source/' };
    expect(getPlausibleSettings({ ...siteUrl, DOCS_PLAUSIBLE_DOMAIN: 'mermaid.js.org' })).toEqual({
      domain: 'mermaid.js.org',
      endpoint: 'https://p.mermaid.live/api/event',
    });
    expect(getPlausibleSettings({ ...siteUrl, DOCS_PLAUSIBLE_DOMAIN: '' }).domain).toBe(
      'mermaid.ai'
    );
  });

  it('reads DOCS_PLAUSIBLE_ENDPOINT, ignoring an empty value', () => {
    expect(
      getPlausibleSettings({ DOCS_PLAUSIBLE_ENDPOINT: 'https://plausible.io/api/event' }).endpoint
    ).toBe('https://plausible.io/api/event');
    expect(getPlausibleSettings({ DOCS_PLAUSIBLE_ENDPOINT: '' }).endpoint).toBe(
      'https://p.mermaid.live/api/event'
    );
  });
});

describe('withoutLinkPayload', () => {
  // A gallery link to the Live Editor carries the visitor's diagram in its fragment (#9309).
  const source = 'flowchart LR\n  secretProjectName --> launchDate';
  const outboundClick = (url: string) => ({
    n: 'Outbound Link: Click',
    u: 'https://mermaid.js.org/syntax/all-examples.html',
    d: 'mermaid.js.org',
    p: { url },
  });

  it('removes the diagram source of a Live Editor link from the event', () => {
    const sent = withoutLinkPayload(outboundClick(liveEditorUrl(source)));
    expect(sent.p).toEqual({ url: 'https://mermaid.live/edit' });
    const encoded = liveEditorUrl(source).split('#base64:')[1];
    expect(JSON.stringify(sent)).not.toContain(encoded);
    expect(JSON.stringify(sent)).not.toContain('secretProjectName');
  });

  it('removes the query of a link', () => {
    const sent = withoutLinkPayload(outboundClick('https://example.com/page?token=abc#section'));
    expect(sent.p).toEqual({ url: 'https://example.com/page' });
  });

  it('keeps the other properties and the event itself', () => {
    const event: { n: string; u: string; d: string; p?: Record<string, string> } = {
      n: 'editor-pick',
      u: 'https://mermaid.js.org/',
      d: 'mermaid.js.org',
    };
    expect(withoutLinkPayload({ ...event, p: { choice: 'open-source' } })).toEqual({
      ...event,
      p: { choice: 'open-source' },
    });
    expect(withoutLinkPayload(event)).toEqual(event);
  });
});
