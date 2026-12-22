// @vitest-environment jsdom
import { init as initPlausibleTracker } from '@plausible-analytics/tracker';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { withoutLinkPayload } from '../plausibleSettings.js';
import {
  BANNER_ROTATION_INTERVAL_MS,
  createBannerRotator,
  getBannerTrackingClasses,
  getTopBarBanners,
} from './topBarBanner.js';

const bannersAt = (now: string, utmSource = 'mermaid_js') =>
  getTopBarBanners(new Date(now), utmSource);

describe('getTopBarBanners', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('returns the four rotating 2027 sign-up banners with no end date', () => {
    expect(bannersAt('2026-12-21T12:00:00-08:00')).toEqual([
      {
        label: "Customize your layout and design in Mermaid's visual editor!",
        button: 'Try now',
        campaign: 'visual_editor_2027',
        href: 'https://mermaid.ai/app/sign-up?utm_source=mermaid_js&utm_medium=banner_ad&utm_campaign=visual_editor_2027',
      },
      {
        label: 'Diagram live with teammates in Mermaid',
        button: 'Try now',
        campaign: 'team_collaboration_2027',
        href: 'https://mermaid.ai/app/sign-up?utm_source=mermaid_js&utm_medium=banner_ad&utm_campaign=team_collaboration_2027',
      },
      {
        label: 'Replace ChatGPT Pro, Mermaid.live, and Lucid Chart with Mermaid',
        button: 'Try now',
        campaign: 'aibundle_2027',
        href: 'https://mermaid.ai/app/sign-up?utm_source=mermaid_js&utm_medium=banner_ad&utm_campaign=aibundle_2027',
      },
      {
        label: 'AI workflows you can read, review, and run.',
        button: 'Try Mermaid Flow',
        campaign: 'flow_2027',
        href: 'https://mermaid.ai/app/sign-up?utm_source=mermaid_js&utm_medium=banner_ad&utm_campaign=flow_2027&redirect=%2Fflow%2Fnew',
      },
    ]);

    expect(bannersAt('2030-01-01T00:00:00Z')).toHaveLength(4);
    expect(bannersAt('2027-01-01T00:00:00Z', 'ai_open_source')[0]?.href).toBe(
      'https://mermaid.ai/app/sign-up?utm_source=ai_open_source&utm_medium=banner_ad&utm_campaign=visual_editor_2027'
    );
  });

  it('builds Plausible tagged-event classes with the banner campaign', () => {
    const [firstBanner] = bannersAt('2027-01-01T00:00:00Z');
    expect(firstBanner).toBeDefined();
    if (!firstBanner) {
      return;
    }
    expect(getBannerTrackingClasses(firstBanner)).toEqual([
      'plausible-event-name=bannerClick',
      'plausible-event-campaign=visual_editor_2027',
    ]);
  });

  it('starts on a random banner, rotates every 5 seconds, and pauses on hover', () => {
    vi.useFakeTimers();
    const banners = bannersAt('2027-01-01T00:00:00Z');
    let currentIndex = -1;
    // floor(0.55 * 4) = 2 (aibundle_2027)
    const rotator = createBannerRotator(
      banners.length,
      (nextIndex) => {
        currentIndex = nextIndex;
      },
      () => 0.55
    );

    expect(banners[currentIndex]?.campaign).toBe('aibundle_2027');

    vi.advanceTimersByTime(BANNER_ROTATION_INTERVAL_MS);
    expect(banners[currentIndex]?.campaign).toBe('flow_2027');

    // Hover pauses rotation
    rotator.pause();
    vi.advanceTimersByTime(BANNER_ROTATION_INTERVAL_MS * 3);
    expect(banners[currentIndex]?.campaign).toBe('flow_2027');

    // Mouseleave resumes rotation and wraps around to index 0
    rotator.resume();
    vi.advanceTimersByTime(BANNER_ROTATION_INTERVAL_MS);
    expect(banners[currentIndex]?.campaign).toBe('visual_editor_2027');

    rotator.stop();
    vi.advanceTimersByTime(BANNER_ROTATION_INTERVAL_MS * 2);
    expect(banners[currentIndex]?.campaign).toBe('visual_editor_2027');
  });

  it('sends bannerClick with custom property campaign through Plausible on click', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {
          return undefined;
        }
        disconnect() {
          return undefined;
        }
      }
    );
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
    initPlausibleTracker({
      domain: 'mermaid.js.org',
      endpoint: 'https://p.mermaid.live/api/event',
      autoCapturePageviews: false,
      outboundLinks: true,
      transformRequest: withoutLinkPayload,
      captureOnLocalhost: true,
    });

    const flowBanner = bannersAt('2027-01-01T00:00:00Z')[3];
    expect(flowBanner).toBeDefined();
    if (!flowBanner) {
      return;
    }
    const link = document.createElement('a');
    link.href = flowBanner.href;
    link.classList.add('unstyled', 'no-tooltip', ...getBannerTrackingClasses(flowBanner));
    link.addEventListener('click', (event) => event.preventDefault());
    document.body.append(link);

    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body)) as {
      n: string;
      p: Record<string, string>;
    };
    expect(body.n).toBe('bannerClick');
    expect(body.p).toEqual({
      campaign: 'flow_2027',
      url: 'https://mermaid.ai/app/sign-up',
    });
  });
});
