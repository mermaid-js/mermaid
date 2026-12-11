/**
 * Where a group's title sits (D624, D899), read the same way by every type that draws titled
 * groups: a group's own value where the type has one, then `<type>.groupTitlePosition`, then the
 * top-level `groupTitlePosition`, then unset (the layout engine's own place). Where the types
 * differ, the difference is an option. The value `auto` leaves the place to core: the group gets
 * `LayoutGroup.titleLadder` instead of a position.
 */
import type { Warning } from '@mermaid-js/core';
import type { ResolvedConfig } from '@mermaid-js/core/config';
import type { LayoutGroup, TitlePosition } from '@mermaid-js/core/layout';

/** The diagram types with a `groupTitlePosition` key, named as their config sections are. */
export type GroupTitleType = 'flowchart' | 'class' | 'er' | 'state' | 'agentflow';

export interface GroupTitleOptions {
  /** Names the type's key in warnings, and prefixes their codes (`FLOWCHART_…`). */
  readonly type: GroupTitleType;
  /**
   * Whether a title can sit at the bottom of its frame. Where it cannot (a type that places its
   * titles from the top), a `bottom-…` value is ignored with a warning, as an unknown one is,
   * and an `auto` title is tried at the top only.
   */
  readonly bottom: boolean;
  /**
   * Where a group can carry its own value (flowchart's `id@{ titlePosition: … }`): the key's
   * name and what the type calls a group, for the warning about a value that is not a position.
   * Without it the reader takes no own value.
   */
  readonly own?: { readonly key: string; readonly noun: string };
}

/** A group's own value, as the author wrote it, and the group it is on. */
export interface OwnTitlePosition {
  readonly value: unknown;
  readonly id: string;
  /** The group's AST id, for the warning. */
  readonly ast: string;
}

/**
 * What a titled group's `LayoutGroup` takes: a position, or for `auto` the end of the ladder core
 * walks (`bottom-center`, or `top-right` for a type with no bottom titles).
 */
export type GroupTitle = Pick<LayoutGroup, 'titlePosition' | 'titleLadder'>;

/** A group's title: its own value, if any, over the config's. Undefined when nothing is set. */
export type GroupTitleReader = (own?: OwnTitlePosition) => GroupTitle | undefined;

/** A value of the keys: a position, or `auto`. */
type Value = TitlePosition | 'auto';

const POSITIONS: readonly TitlePosition[] = [
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];

const TOP: readonly TitlePosition[] = POSITIONS.filter((p) => p.startsWith('top'));
const AUTO = 'auto';

/**
 * Reads the config's title position once and returns the reader of each group's. A value that is
 * not `auto` or a position the type takes is ignored with a warning, and the next level applies:
 * a config key's warns `<TYPE>_CONFIG_IGNORED` once, a group's own warns `<TYPE>_TITLE_POSITION`
 * once per group. A group's own value, `auto` included, does not pass to the groups nested in it:
 * each group is read alone.
 */
export function groupTitlePositions(
  config: Pick<ResolvedConfig, 'groupTitlePosition' | GroupTitleType>,
  options: GroupTitleOptions,
  warn: (warning: Warning) => void
): GroupTitleReader {
  const { type, own } = options;
  const allowed: readonly unknown[] = [...(options.bottom ? POSITIONS : TOP), AUTO];
  const values = allowed.join(', ');
  const code = type.toUpperCase();
  const valid = (value: unknown): value is Value => allowed.includes(value);
  const title = (value: Value | undefined): GroupTitle | undefined => {
    if (value === AUTO) return { titleLadder: options.bottom ? 'bottom-center' : 'top-right' };
    return value && { titlePosition: value };
  };
  const read = (value: unknown, path: string, next: () => Value | undefined) => {
    if (value === undefined) return next();
    if (valid(value)) return value;
    const resolved = next();
    warn({
      code: `${code}_CONFIG_IGNORED`,
      message: `Ignored ${path}: it is not one of ${values}; using ${resolved ?? 'the default'}`,
      path,
    });
    return resolved;
  };
  const fallback = read(config[type]?.groupTitlePosition, `${type}.groupTitlePosition`, () =>
    read(config.groupTitlePosition, 'groupTitlePosition', () => undefined)
  );
  return (group) => {
    if (own === undefined || group?.value === undefined) return title(fallback);
    if (valid(group.value)) return title(group.value);
    warn({
      code: `${code}_TITLE_POSITION`,
      message: `Ignored ${own.key} of ${own.noun} "${group.id}": it is not one of ${values}; using ${fallback ?? 'the default'}`,
      astIds: [group.ast],
    });
    return title(fallback);
  };
}

/**
 * Gives `group` its title: the label's size, and from `read` its position or, for `auto`, the
 * ladder mark that `ctx.layout` reads (D899). A label with no height is no title, and the group
 * is left as it is.
 */
export function titleGroup(
  group: LayoutGroup,
  label: { readonly width: number; readonly height: number },
  read: GroupTitleReader
): LayoutGroup {
  if (label.height > 0)
    Object.assign(group, { title: { width: label.width, height: label.height } }, read());
  return group;
}
