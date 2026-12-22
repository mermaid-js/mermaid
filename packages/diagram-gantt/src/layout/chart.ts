/**
 * One chart's frame: what every part of the layout reads (v12 `draw`'s locals): the size, the
 * rows, the section colour slots, the time scale and the bounds being grown.
 */
import type { Schedule, ScheduledTask } from '../schedule/index.ts';
import { Bounds } from './bounds.ts';
import type { Env } from './env.ts';
import { rowsOf, type Rows } from './rows.ts';
import type { GanttModel } from '../model.ts';

export const isVert = (t: ScheduledTask): boolean => t.task.tags.includes('vert');
export const resolved = (t: ScheduledTask): boolean => t.start !== undefined && t.end !== undefined;

export interface Domain {
  readonly start: number;
  readonly end: number;
}

export interface Chart {
  readonly env: Env;
  readonly model: GanttModel;
  /** Each task's section name (v12 `type`), `''` before the first section. */
  readonly names: readonly string[];
  readonly plan: Schedule;
  /** v12 `w` and `h`. */
  readonly w: number;
  readonly h: number;
  /** A row's pitch: `barHeight + barGap`. */
  readonly gap: number;
  readonly plotWidth: number;
  readonly rows: Rows;
  /** Tasks that take a row (not `vert`), in source order. */
  readonly plain: readonly ScheduledTask[];
  readonly domain?: Domain;
  /** The section colour slot of a section name. */
  slot(section: string): number;
  /** A time on the plot, from 0 (v12 `timeScale`). */
  scale(t: number): number;
  readonly bounds: Bounds;
}

/**
 * v12 `scaleTime().domain([min start, max end])` over every task, `vert` included; undefined
 * when no task with a row resolved (D277: nothing to schedule).
 *
 * When that domain runs forwards, its end also reaches the latest start. A task that ends before
 * its start is drawn 0 wide at its start; when it starts after every other task's end, v12's
 * domain left it outside the plot, where its fixed viewBox cut it off and the bounds (D224) would
 * stretch to reach it (D961, #9335). Every other task starts before it ends, so the domain is
 * v12's.
 *
 * v12's domain runs backwards when every start is after every end, so every task ends before it
 * starts. A backwards scale maps each task's start left of its end, so each is drawn as a bar, and
 * one such task fills the plot, as in v12. With several, v12's domain (min start, max end) leaves
 * the latest start and the earliest end outside the plot. Here it runs from the latest start to
 * the earliest end, so every task is inside it (D961); with one task, that is v12's domain.
 */
function domainOf(tasks: readonly ScheduledTask[]): Domain | undefined {
  if (!tasks.some((t) => !isVert(t) && resolved(t))) return undefined;
  let start = Infinity;
  let end = -Infinity;
  let lastStart = -Infinity;
  let firstEnd = Infinity;
  for (const t of tasks) {
    if (t.start !== undefined) start = Math.min(start, t.start);
    if (t.start !== undefined) lastStart = Math.max(lastStart, t.start);
    if (t.end !== undefined) end = Math.max(end, t.end);
    if (t.end !== undefined) firstEnd = Math.min(firstEnd, t.end);
  }
  return start <= end
    ? { start, end: Math.max(end, lastStart) }
    : { start: lastStart, end: firstEnd };
}

/** A linear time scale onto [0, `width`], rounded (d3 `scaleTime().rangeRound`). */
function scaleOf(domain: Domain | undefined, width: number): (t: number) => number {
  const span = domain ? domain.end - domain.start : 0;
  if (!domain || span === 0) return () => Math.round(width / 2);
  // d3 maps every value of a one-instant domain to the middle of the range.
  return (t) => Math.round(width * ((t - domain.start) / span));
}

export function chartOf(env: Env, model: GanttModel, plan: Schedule): Chart {
  const names = model.tasks.map((t) =>
    t.section === undefined ? '' : (model.sections[t.section]?.text ?? '')
  );
  const rows = rowsOf(plan.tasks, names, env.compact);
  const gap = env.barHeight + env.barGap;
  const w = env.width;
  const h = 2 * env.topPadding + rows.count * gap;
  const plotWidth = w - env.leftPadding - env.rightPadding;
  const plain = plan.tasks.filter((t) => !isVert(t));
  // Unique sections of the tasks with rows, in order (v12 `categories`).
  const categories = new Map<string, number>();
  for (const t of plain) {
    const name = names[t.index]!;
    if (!categories.has(name)) categories.set(name, categories.size);
  }
  const domain = domainOf(plan.tasks);
  return {
    env,
    model,
    names,
    plan,
    w,
    h,
    gap,
    plotWidth,
    rows,
    plain,
    ...(domain ? { domain } : {}),
    slot(section) {
      const i = categories.get(section);
      return i === undefined ? 0 : i % env.numberSectionStyles;
    },
    scale: scaleOf(domain, plotWidth),
    bounds: new Bounds().point(0, 0).point(w, h),
  };
}

/** v12's `taskArray.sort(taskCompare)`: by start, stable; unresolved tasks compare equal. */
export function byStart(tasks: readonly ScheduledTask[]): ScheduledTask[] {
  return [...tasks].sort((a, b) =>
    a.start === undefined || b.start === undefined ? 0 : a.start - b.start
  );
}
