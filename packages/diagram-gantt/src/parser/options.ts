/** What a gantt parse takes and gives. */
import type { Limits } from '@mermaid-js/core/limits';
import type { ParseOptions, ParseResult } from '@mermaid-js/core/parser-kit';
import type { GanttModel } from '../model.ts';
import type { GanttDocument } from './ast.ts';

/**
 * `maxNodes` is the integrator's cap on sections and tasks (core `DEFAULT_LIMITS.maxNodes` when
 * absent, R-SEC-5).
 */
export interface GanttParseOptions extends ParseOptions, Partial<Pick<Limits, 'maxNodes'>> {}

export type GanttParseResult = ParseResult<GanttModel, GanttDocument>;
