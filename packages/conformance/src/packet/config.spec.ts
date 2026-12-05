/**
 * #462: the `packet` config section against v12 12.2.0's `packetDb.getConfig()`
 * (`cleanAndMerge({...DEFAULT_PACKET_CONFIG, ...getConfig().packet})`): the plugin's generated
 * defaults, and the section a render hands the layout, equal what v12's DB returns for the same
 * site config. v12's side is that `getConfig()`, printed once from 12.2.0 (D863, #1614); it has
 * no `useWidth` key (only v12's gantt read one). v12's `getConfig()` adds the bit numbers' room
 * to `paddingY` when `showBits` is on (`db.ts:49-51`); v13's config keeps the author's value and
 * the layout adds `PACKET_METRICS.bitsPadding` (`PacketLayout.paddingY`), so the v12 side takes
 * it off again. Out-of-range values are D342's and are gated by the parser and layout specs.
 */
import { packet, PACKET_CONFIG_DEFAULTS } from '@mermaid-js/diagram-packet';
import { PACKET_METRICS } from '@mermaid-js/diagram-packet/testing';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';

const BODY = 'packet\n  0-15: "a"\n';

type Config = Record<string, unknown>;

/** v12 12.2.0's `packetDb.getConfig()` for `BODY` with no config. */
const V12_DEFAULTS: Config = {
  useMaxWidth: true,
  rowHeight: 32,
  bitWidth: 32,
  bitsPerRow: 32,
  showBits: true,
  bitOrder: 'ascending',
  paddingX: 5,
  paddingY: 15,
};

/** v12's DB config without the bit numbers' room in `paddingY`, as v13's config holds it. */
function asV13(v12: Config): Config {
  return v12.showBits
    ? { ...v12, paddingY: Number(v12.paddingY) - PACKET_METRICS.bitsPadding }
    : v12;
}

/** The `packet` section v13's layout is handed under `site` config. */
async function v13Config(site: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  let seen: Record<string, unknown> | undefined;
  const spy = {
    ...packet,
    layout: (...args: Parameters<typeof packet.layout>) => {
      seen = { ...(args[1].config.packet as Record<string, unknown>) };
      return packet.layout(...args);
    },
  };
  const m = createMermaid();
  m.initialize({ deterministic: true, ...site });
  await m.registerExternalDiagrams([spy], { lazyLoad: false, replace: true });
  await m.render('cfg', BODY);
  if (!seen) throw new Error('the layout was not called');
  return seen;
}

const keysOf = (old: object, now: Record<string, unknown>): object =>
  Object.fromEntries(Object.keys(old).map((k) => [k, now[k]]));

describe('packet config against v12 12.2.0 (#462)', () => {
  it('the plugin’s generated defaults are v12’s', () => {
    expect(packet.configDefaults).toEqual(asV13(V12_DEFAULTS));
  });

  it('the parser and layout fall back to the same defaults (D342)', () => {
    const { useMaxWidth: _svgOnly, ...lengths } = packet.configDefaults;
    expect(PACKET_CONFIG_DEFAULTS).toEqual(lengths);
  });

  it('a site packet config reaches the layout as v12’s DB has it', async () => {
    const site = {
      packet: { rowHeight: 20, bitWidth: 16, bitsPerRow: 16, showBits: false, paddingX: 2 },
    };
    const old = asV13({
      useMaxWidth: true,
      rowHeight: 20,
      bitWidth: 16,
      bitsPerRow: 16,
      showBits: false,
      bitOrder: 'ascending',
      paddingX: 2,
      paddingY: 5,
    });
    expect(keysOf(old, await v13Config(site))).toEqual(old);
  });

  it('bitOrder descending reaches the layout', async () => {
    const site = { packet: { bitOrder: 'descending', useMaxWidth: false } };
    const old = asV13({
      useMaxWidth: false,
      rowHeight: 32,
      bitWidth: 32,
      bitsPerRow: 32,
      showBits: true,
      bitOrder: 'descending',
      paddingX: 5,
      paddingY: 15,
    });
    expect(keysOf(old, await v13Config(site))).toEqual(old);
  });
});
