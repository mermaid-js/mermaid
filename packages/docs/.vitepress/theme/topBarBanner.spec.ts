import { describe, expect, it } from 'vitest';
import { getTopBarBanner } from './topBarBanner.js';

const bannerAt = (now: string) => getTopBarBanner(new Date(now), 'mermaid_js');

describe('getTopBarBanner', () => {
  it('shows the API Product Hunt banner on December 10th PT', () => {
    expect(bannerAt('2026-12-10T12:00:00-08:00')).toEqual({
      label: 'Today’s the day: Mermaid API is live on Product Hunt.',
      button: 'Check it out',
      href: 'https://www.producthunt.com/products/mermaid-chart?launch=mermaid-api',
      variant: 'product-hunt',
    });
  });

  it('switches to the API GA banner from December 11th to December 31st PT', () => {
    expect(bannerAt('2026-12-11T00:00:00-08:00')).toEqual({
      label: 'New: Mermaid API. Validate, render, generate, and repair diagrams in one call.',
      button: 'Get an API key',
      href: 'https://api.mermaid.ai/console?utm_source=mermaid_js&utm_medium=banner_ad&utm_campaign=api_ga',
    });
    expect(bannerAt('2026-12-31T23:58:59-08:00')?.button).toBe('Get an API key');
  });

  it('falls back to the JS26 coupon after December 31st PT', () => {
    expect(bannerAt('2026-12-31T23:59:00-08:00')).toEqual({
      label: 'Try Mermaid Advanced Editor — OSS users get 10% off with code JS26',
      button: 'Get started',
      href: 'https://mermaid.ai/app/user/billing/checkout?utm_source=mermaid_js&utm_medium=banner_ad&utm_campaign=oss_coupon&coupon=arDfyFT8',
    });
  });
});
