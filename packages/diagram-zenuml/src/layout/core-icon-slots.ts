// Type names only, from ZenUML Core IconKeys.ts. No icon artwork is included.
// Copyright (c) 2022 Peng Xiao. MIT license, see ../../LICENSE-ZENUML-CORE.
import names from './core-icon-names.json' with { type: 'json' };

const RESERVED_ICON_NAMES: ReadonlySet<string> = new Set(names);

export function reservesCoreIconSlot(annotator: string | undefined): boolean {
  return annotator !== undefined && RESERVED_ICON_NAMES.has(annotator.toLowerCase());
}
