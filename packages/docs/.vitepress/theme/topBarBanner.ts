export interface TopBarBanner {
  /** The `utm_campaign` of the link, also sent as the `campaign` of the `bannerClick` event. */
  campaign: string;
  label: string;
  button: string;
  href: string;
}

interface Campaign {
  campaign: string;
  label: string;
  button: string;
  params?: Record<string, string>;
}

const SIGN_UP_URL = 'https://mermaid.ai/app/sign-up';

/** How long each banner of the rotation stays up. */
export const TOP_BAR_BANNER_ROTATION_MS = 5_000;

/** The banners rotate in this order, the same set mermaid.live shows. */
const campaigns: Campaign[] = [
  {
    campaign: 'visual_editor_2027',
    label: 'Customize your layout and design in Mermaid’s visual editor!',
    button: 'Try now',
  },
  {
    campaign: 'team_collaboration_2027',
    label: 'Diagram live with teammates in Mermaid',
    button: 'Try now',
  },
  {
    campaign: 'aibundle_2027',
    label: 'Replace ChatGPT Pro, Mermaid.live, and Lucid Chart with Mermaid',
    button: 'Try now',
  },
  {
    campaign: 'flow_2027',
    label: 'AI workflows you can read, review, and run.',
    button: 'Try Mermaid Flow',
    params: { redirect: '/flow/new' },
  },
];

export const getTopBarBanners = (utmSource: string): TopBarBanner[] =>
  campaigns.map(({ campaign, label, button, params }) => ({
    campaign,
    label,
    button,
    href: `${SIGN_UP_URL}?${new URLSearchParams({
      utm_source: utmSource,
      utm_medium: 'banner_ad',
      utm_campaign: campaign,
      ...params,
    }).toString()}`,
  }));
