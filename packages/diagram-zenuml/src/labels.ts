import type { ZenumlModel, ZenumlStatement } from './model.ts';

function pushIfPresent(out: string[], value: string | undefined): void {
  if (value !== undefined && value !== '') out.push(value);
}

function collectStatement(out: string[], stmt: ZenumlStatement): void {
  pushIfPresent(out, stmt.comment);
  if (stmt.kind === 'sync' || stmt.kind === 'create') {
    pushIfPresent(out, stmt.assigneeType);
    pushIfPresent(out, stmt.assignee);
    if (stmt.kind === 'sync') pushIfPresent(out, stmt.method);
    pushIfPresent(out, stmt.args);
    collectStatements(out, stmt.statements);
    return;
  }
  if (stmt.kind === 'fragment') {
    pushIfPresent(out, stmt.label);
    for (const section of stmt.sections) {
      pushIfPresent(out, section.label);
      collectStatements(out, section.statements);
    }
    return;
  }
  pushIfPresent(out, stmt.label);
}

function collectStatements(out: string[], statements: readonly ZenumlStatement[]): void {
  for (const stmt of statements) collectStatement(out, stmt);
}

/**
 * Every raw user label in a {@link ZenumlModel} (`DiagramPlugin.labels`, D178): title,
 * participant labels and stereotypes, group labels, message labels/methods/args/assignees,
 * comments, fragment and section labels, reference labels and divider labels.
 */
export function zenumlLabels(model: ZenumlModel): readonly string[] {
  const out: string[] = [];
  pushIfPresent(out, model.title);
  for (const p of model.participants) {
    pushIfPresent(out, p.label);
    pushIfPresent(out, p.stereotype);
  }
  for (const g of model.groups) {
    pushIfPresent(out, g.label);
  }
  collectStatements(out, model.statements);
  return out;
}
