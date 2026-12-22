type TopBarBannerVariant = 'product-hunt';

export interface TopBarBanner {
  label: string;
  button: string;
  href: string;
  campaign?: string;
  variant?: TopBarBannerVariant;
}

interface PromotionItem {
  label: string;
  button: string;
  campaign?: string;
  href?: string;
  origin?: string;
  path?: string;
  params?: Record<string, string>;
}

interface Promotion {
  /** ISO timestamps with an offset; Pacific time is UTC-8 through the winter. */
  start?: string;
  end?: string;
  variant?: TopBarBannerVariant;
  items: readonly PromotionItem[];
}

export const BANNER_ROTATION_INTERVAL_MS = 5_000;

export interface BannerRotator {
  pause: () => void;
  resume: () => void;
  stop: () => void;
}

export const createBannerRotator = (
  count: number,
  onSelect: (index: number) => void,
  random: () => number = Math.random
): BannerRotator => {
  if (count <= 0) {
    return {
      pause: () => undefined,
      resume: () => undefined,
      stop: () => undefined,
    };
  }
  let current = Math.floor(random() * count);
  let paused = false;
  onSelect(current);

  const timer =
    count > 1
      ? setInterval(() => {
          if (!paused) {
            current = (current + 1) % count;
            onSelect(current);
          }
        }, BANNER_ROTATION_INTERVAL_MS)
      : undefined;

  return {
    pause: () => {
      paused = true;
    },
    resume: () => {
      paused = false;
    },
    stop: () => {
      if (timer !== undefined) {
        clearInterval(timer);
      }
    },
  };
};

const promotions: Promotion[] = [
  {
    items: [
      {
        label: "Customize your layout and design in Mermaid's visual editor!",
        button: 'Try now',
        campaign: 'visual_editor_2027',
        path: '/app/sign-up',
      },
      {
        label: 'Diagram live with teammates in Mermaid',
        button: 'Try now',
        campaign: 'team_collaboration_2027',
        path: '/app/sign-up',
      },
      {
        label: 'Replace ChatGPT Pro, Mermaid.live, and Lucid Chart with Mermaid',
        button: 'Try now',
        campaign: 'aibundle_2027',
        path: '/app/sign-up',
      },
      {
        label: 'AI workflows you can read, review, and run.',
        button: 'Try Mermaid Flow',
        campaign: 'flow_2027',
        path: '/app/sign-up',
        params: { redirect: '/flow/new' },
      },
    ],
  },
];

const startOf = (promotion: Promotion) =>
  promotion.start ? Date.parse(promotion.start) : Number.NEGATIVE_INFINITY;
const endOf = (promotion: Promotion) =>
  promotion.end ? Date.parse(promotion.end) : Number.POSITIVE_INFINITY;

const buildBannerHref = (item: PromotionItem, utmSource: string): string => {
  if (item.href) {
    return item.href;
  }
  const params = new URLSearchParams({
    utm_source: utmSource,
    utm_medium: 'banner_ad',
    ...(item.campaign && { utm_campaign: item.campaign }),
    ...item.params,
  });
  return `${item.origin ?? 'https://mermaid.ai'}${item.path ?? ''}?${params.toString()}`;
};

export const getBannerTrackingClasses = (banner: TopBarBanner): string[] => [
  'plausible-event-name=bannerClick',
  ...(banner.campaign ? [`plausible-event-campaign=${banner.campaign}`] : []),
];

/** The running promotion that ends soonest wins, the same rule mermaid.live uses. */
export const getTopBarBanners = (now: Date, utmSource: string): TopBarBanner[] => {
  const time = now.getTime();
  const [promotion] = promotions
    .filter((candidate) => startOf(candidate) <= time && time < endOf(candidate))
    .sort((a, b) => endOf(a) - endOf(b));
  if (!promotion) {
    return [];
  }
  return promotion.items.map((item) => ({
    label: item.label,
    button: item.button,
    href: buildBannerHref(item, utmSource),
    ...(item.campaign && { campaign: item.campaign }),
    ...(promotion.variant && { variant: promotion.variant }),
  }));
};
