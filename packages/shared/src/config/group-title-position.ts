/**
 * Where a group's title sits (D624, D897), read the same way by every type that draws titled
 * groups: a group's own value where the type has one, then `<type>.groupTitlePosition`, then the
 * top-level `groupTitlePosition`, then unset (the layout engine's own place). Where the types
 * differ, the difference is an option.
 */
import type { Warning } from '@mermaid-js/core';
import type { ResolvedConfig } from '@mermaid-js/core/config';
import type { TitlePosition } from '@mermaid-js/core/layout';

/** The diagram types with a `groupTitlePosition` key, named as their config sections are. */
export type GroupTitleType = 'flowchart' | 'class' | 'er' | 'state' | 'agentflow';

export interface GroupTitleOptions {
  /** Names the type's key in warnings, and prefixes their codes (`FLOWCHART_…`). */
  readonly type: GroupTitleType;
  /**
   * Whether a title can sit at the bottom of its frame. Where it cannot (a type that places its
   * titles from the top), a `bottom-…` value is ignored with a warning, as an unknown one is.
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

/** A group's title position: its own value, if any, over the config's. */
export type GroupTitleReader = (own?: OwnTitlePosition) => TitlePosition | undefined;

const POSITIONS: readonly TitlePosition[] = [
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];

const TOP: readonly TitlePosition[] = POSITIONS.filter((p) => p.startsWith('top'));

/**
 * Reads the config's title position once and returns the reader of each group's. A value that is
 * not a position the type takes is ignored with a warning, and the next level applies: a config
 * key's warns `<TYPE>_CONFIG_IGNORED` once, a group's own warns `<TYPE>_TITLE_POSITION` once per
 * group. A group's own value does not pass to the groups nested in it: each group is read alone.
 */
export function groupTitlePositions(
  config: Pick<ResolvedConfig, 'groupTitlePosition' | GroupTitleType>,
  options: GroupTitleOptions,
  warn: (warning: Warning) => void
): GroupTitleReader {
  const { type, own } = options;
  const allowed: readonly unknown[] = options.bottom ? POSITIONS : TOP;
  const values = allowed.join(', ');
  const code = type.toUpperCase();
  const valid = (value: unknown): value is TitlePosition => allowed.includes(value);
  const read = (value: unknown, path: string, next: TitlePosition | undefined) => {
    if (value === undefined || valid(value)) return value ?? next;
    warn({
      code: `${code}_CONFIG_IGNORED`,
      message: `Ignored ${path}: it is not one of ${values}; using ${next ?? 'the default'}`,
      path,
    });
    return next;
  };
  const fallback = read(
    config[type]?.groupTitlePosition,
    `${type}.groupTitlePosition`,
    read(config.groupTitlePosition, 'groupTitlePosition', undefined)
  );
  return (group) => {
    if (own === undefined || group?.value === undefined) return fallback;
    if (valid(group.value)) return group.value;
    warn({
      code: `${code}_TITLE_POSITION`,
      message: `Ignored ${own.key} of ${own.noun} "${group.id}": it is not one of ${values}; using ${fallback ?? 'the default'}`,
      astIds: [group.ast],
    });
    return fallback;
  };
}
