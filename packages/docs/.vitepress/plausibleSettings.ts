import { getDocsHostname } from './siteUrl.js';

type Env = Record<string, string | undefined>;

export interface PlausibleSettings {
  domain: string;
  endpoint: string;
}

const DEFAULT_ENDPOINT = 'https://p.mermaid.live/api/event';

/**
 * Where the docs report analytics: the Plausible site is `DOCS_PLAUSIBLE_DOMAIN`, falling back
 * to the docs hostname (`mermaid.js.org`, or `mermaid.ai` for
 * `DOCS_SITE_URL=https://mermaid.ai/open-source/`), sent to `DOCS_PLAUSIBLE_ENDPOINT`
 * (default: the self-hosted Plausible at p.mermaid.live). Empty values count as unset.
 */
export const getPlausibleSettings = (env: Env = process.env): PlausibleSettings => ({
  domain: env.DOCS_PLAUSIBLE_DOMAIN?.length ? env.DOCS_PLAUSIBLE_DOMAIN : getDocsHostname(env),
  endpoint: env.DOCS_PLAUSIBLE_ENDPOINT?.length ? env.DOCS_PLAUSIBLE_ENDPOINT : DEFAULT_ENDPOINT,
});

/** The part of a Plausible event this module reads. */
interface EventPayload {
  p?: Record<string, string | number | boolean>;
}

/**
 * Removes the query and the fragment of the link in a link-click event (`props.url`). A link
 * can carry what the visitor wrote: "Open in Live Editor" holds the whole diagram source in its
 * fragment. Analytics only needs to know where the link goes (#9309).
 */
export const withoutLinkPayload = <T extends EventPayload>(payload: T): T => {
  const url = payload.p?.url;
  if (typeof url !== 'string') {
    return payload;
  }
  return { ...payload, p: { ...payload.p, url: url.replace(/[?#].*$/s, '') } };
};
