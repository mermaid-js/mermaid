export type TopBarBannerVariant = 'product-hunt';

export interface TopBarBanner {
  label: string;
  button: string;
  href: string;
  variant?: TopBarBannerVariant;
}

interface Campaign {
  /** ISO timestamps with an offset; Pacific time is UTC-8 through the winter. */
  start?: string;
  end?: string;
  label: string;
  button: string;
  href?: string;
  origin?: string;
  path?: string;
  params?: Record<string, string>;
  variant?: TopBarBannerVariant;
}

const campaigns: Campaign[] = [
  {
    start: '2026-12-10T00:01:00-08:00',
    end: '2026-12-11T00:00:00-08:00',
    label: 'Today’s the day: Mermaid API is live on Product Hunt.',
    button: 'Check it out',
    href: 'https://www.producthunt.com/products/mermaid-chart?launch=mermaid-api',
    variant: 'product-hunt',
  },
  {
    start: '2026-12-11T00:00:00-08:00',
    end: '2026-12-31T23:59:00-08:00',
    label: 'New: Mermaid API. Validate, render, generate, and repair diagrams in one call.',
    button: 'Get an API key',
    origin: 'https://api.mermaid.ai',
    path: '/console',
    params: { utm_campaign: 'api_ga' },
  },
  {
    label: 'Try Mermaid Advanced Editor — OSS users get 10% off with code JS26',
    button: 'Get started',
    path: '/app/user/billing/checkout',
    params: { utm_campaign: 'oss_coupon', coupon: 'arDfyFT8' },
  },
];

const startOf = (campaign: Campaign) =>
  campaign.start ? Date.parse(campaign.start) : Number.NEGATIVE_INFINITY;
const endOf = (campaign: Campaign) =>
  campaign.end ? Date.parse(campaign.end) : Number.POSITIVE_INFINITY;

/** The running campaign that ends soonest wins, the same rule mermaid.live uses. */
export const getTopBarBanner = (now: Date, utmSource: string): TopBarBanner | undefined => {
  const time = now.getTime();
  const [campaign] = campaigns
    .filter((candidate) => startOf(candidate) <= time && time < endOf(candidate))
    .sort((a, b) => endOf(a) - endOf(b));
  if (!campaign) {
    return undefined;
  }
  const href =
    campaign.href ??
    `${campaign.origin ?? 'https://mermaid.ai'}${campaign.path ?? ''}?${new URLSearchParams({
      utm_source: utmSource,
      utm_medium: 'banner_ad',
      ...campaign.params,
    }).toString()}`;
  return {
    label: campaign.label,
    button: campaign.button,
    href,
    ...(campaign.variant && { variant: campaign.variant }),
  };
};
