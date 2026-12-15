/**
 * Bridges documented Mermaid syntax to the equivalent ZenUML Core drawing
 * model. The original AST and diagnostic ranges remain those of the parser.
 */
import { LimitError, type Limits } from '@mermaid-js/core/limits';
import { lex } from '../parser/lexer.ts';
import { T } from '../parser/tokens.ts';
import {
  IMPLICIT_STARTER,
  type ZenumlCreateMessage,
  type ZenumlLateAlias,
  type ZenumlModel,
  type ZenumlParticipant,
  type ZenumlStatement,
  type ZenumlSyncMessage,
} from '../model.ts';

// Core's expr grammar has no postfix indexing. This projection covers its
// recoverable numeric-index form and an optional following bare call. Richer
// operator, call, and block tails keep Mermaid's parsed meaning.
const NUMERIC_INDEX =
  /^([\p{L}_][\p{L}\p{N}_]*)\s*\[\s*[0-9]+\s*\](?:\s*,\s*(\[[a-z_][a-z0-9_-]*\]\s*)?([\p{L}_][\p{L}\p{N}_]*))?$/iu;

function numericIndex(stmt: ZenumlSyncMessage): RegExpExecArray | null {
  if (stmt.assignee || stmt.hasBlock || stmt.from === stmt.to || !stmt.args || !stmt.method) {
    return null;
  }
  const match = NUMERIC_INDEX.exec(stmt.args);
  if (!match) return null;
  for (const name of [match[1], match[3]]) {
    if (name !== undefined && lex(name, 0, []).kind[0] !== T.Ident) return null;
  }
  return match;
}

function addLeadingType(model: ZenumlModel, participants: ZenumlParticipant[]): void {
  // Core's header accepts a bare participant before the first assignment.
  // A leading type name is consumed there only before the diagram body starts.
  const first = model.statements[0];
  if (!model.starter && first && 'assigneeType' in first && first.assigneeType) {
    const type = first.assigneeType;
    if (!participants.some((p) => p.id === type)) {
      const target = participants.findIndex((p) => !p.explicit);
      participants.splice(target < 0 ? participants.length : target, 0, {
        id: type,
        label: type,
        kind: 'participant',
        explicit: true,
        ast: first.ast,
      });
    }
  }
}

function checkProjectedLimit(name: 'maxEdges' | 'maxNodes', limit: number, actual: number): void {
  if (actual <= limit) return;
  const item = name === 'maxEdges' ? 'message' : 'participant';
  throw new LimitError(name, limit, actual, `Core compatibility exceeds the ${item} limit.`);
}

function projectCall(
  stmt: ZenumlSyncMessage | ZenumlCreateMessage,
  model: ZenumlModel,
  statements: readonly ZenumlStatement[]
): ZenumlSyncMessage | ZenumlCreateMessage {
  // Before the first message, Core treats its leading type as a declaration.
  if (stmt !== model.statements[0] || model.starter || stmt.assigneeType === undefined) {
    return { ...stmt, statements };
  }
  const { assigneeType: _, ...call } = stmt;
  return { ...call, statements };
}

export function projectCoreCompatibility(
  model: ZenumlModel,
  limits: Pick<Limits, 'maxEdges' | 'maxNodes'>
): {
  readonly model: ZenumlModel;
  readonly source: ReadonlyMap<string, string>;
  readonly emptyAfter: ReadonlyMap<string, number>;
} {
  const source = new Map<string, string>();
  const emptyAfter = new Map<string, number>();
  const removed = new Set<string>();
  const used = new Set<string>();
  const priorDeclarations = new Map<string, ZenumlParticipant | undefined>();
  const aliasesByPosition = new Map<string, ZenumlLateAlias[]>();
  let hasImplicitStarter = model.hasImplicitStarter;
  let edges = 0;

  for (const alias of model.coreRecovery?.lateAliases ?? []) {
    const aliases = aliasesByPosition.get(alias.after) ?? [];
    aliases.push(alias);
    aliasesByPosition.set(alias.after, aliases);
    if (!priorDeclarations.has(alias.name)) priorDeclarations.set(alias.name, alias.previous);
  }

  function selfCall(ast: string, method: string, owner?: string): ZenumlSyncMessage {
    const from = owner ?? model.starter ?? IMPLICIT_STARTER;
    if (from === IMPLICIT_STARTER) hasImplicitStarter = true;
    edges++;
    return {
      kind: 'sync',
      ast,
      from,
      to: from,
      method,
      statements: [],
      ...(!owner && model.starter !== undefined ? { targetsVirtualStarter: true } : {}),
    };
  }

  function splitNumericIndex(
    original: ZenumlSyncMessage,
    match: RegExpExecArray,
    owner?: string
  ): ZenumlStatement[] {
    const { args: _, ...target } = original;
    const [, variable, shortcode, trailing] = match;
    const method = original.ast + ':core-method';
    const name = original.ast + ':core-index-name';
    source.set(method, original.ast);
    source.set(name, original.ast);
    // The failed statement, opening bracket and numeric tail each leave an
    // empty StatContext. Core's EmptyStatementVM still consumes one row margin.
    emptyAfter.set(name, 3);
    const result: ZenumlStatement[] = [
      { ...target, method: '' },
      selfCall(method, original.method + '(', owner),
      selfCall(name, variable!, owner),
    ];
    if (trailing !== undefined) {
      const tail = original.ast + ':core-index-tail';
      source.set(tail, original.ast);
      const prefix = shortcode ? shortcode.trimEnd() + ' ' : '';
      result.push(selfCall(tail, prefix + trailing, owner));
    }
    return result;
  }

  function projectStatement(stmt: ZenumlStatement, owner?: string): ZenumlStatement[] {
    const recoveredCreation = model.coreRecovery?.creationLabels[stmt.ast];
    if (stmt.kind === 'create' && recoveredCreation !== undefined) {
      removed.add(stmt.to);
      return [
        {
          ...selfCall(stmt.ast, recoveredCreation, owner),
          ...(stmt.args === undefined ? {} : { args: stmt.args }),
          ...(stmt.comment === undefined ? {} : { comment: stmt.comment }),
        },
      ];
    }
    if ('from' in stmt) {
      used.add(stmt.from);
      used.add(stmt.to);
      edges++;
    }
    const index = stmt.kind === 'sync' ? numericIndex(stmt) : null;
    if (stmt.kind === 'sync' && index) return splitNumericIndex(stmt, index, owner);
    if (stmt.kind === 'sync' || stmt.kind === 'create') {
      return [projectCall(stmt, model, project(stmt.statements, stmt.to))];
    }
    if (stmt.kind === 'fragment') {
      return [
        {
          ...stmt,
          sections: stmt.sections.map((section) => ({
            ...section,
            statements: project(section.statements, owner),
          })),
        },
      ];
    }
    if (stmt.kind !== 'ref') return [stmt];
    return projectRef(stmt, owner);
  }

  function projectRef(
    stmt: Extract<ZenumlStatement, { kind: 'ref' }>,
    owner: string | undefined
  ): ZenumlStatement[] {
    if (!stmt.explicitLabel) {
      stmt.participants.forEach((id) => used.add(id));
      return [stmt];
    }

    const [title, ...targets] = stmt.participants;
    if (title !== undefined) removed.add(title);
    targets.forEach((id) => used.add(id));
    const call = stmt.ast + ':core-tail';
    source.set(call, stmt.ast);
    const { explicitLabel: _, ...ref } = stmt;
    return [
      { ...ref, label: title ?? '', participants: targets },
      selfCall(call, stmt.label, owner),
    ];
  }

  function project(statements: readonly ZenumlStatement[], owner?: string): ZenumlStatement[] {
    return statements.flatMap((stmt) => {
      const out = projectStatement(stmt, owner);
      for (const alias of aliasesByPosition.get(stmt.ast) ?? []) {
        const name = alias.ast + ':core-name';
        const label = alias.ast + ':core-alias';
        source.set(name, alias.ast);
        source.set(label, alias.ast);
        out.push(selfCall(name, alias.name, owner), selfCall(label, alias.label, owner));
      }
      return out;
    });
  }

  const statements = project(model.statements);
  checkProjectedLimit('maxEdges', limits.maxEdges, edges);
  const participants = model.participants.flatMap((p): ZenumlParticipant[] => {
    if (priorDeclarations.has(p.id)) {
      const prior = priorDeclarations.get(p.id);
      if (prior) return [prior];
      if (!used.has(p.id)) return [];
      return [{ id: p.id, ast: p.ast, label: p.id, kind: 'participant', explicit: false }];
    }
    if (removed.has(p.id) && !p.explicit && !used.has(p.id)) return [];
    if (p.createdBy && model.coreRecovery?.creationLabels[p.createdBy] !== undefined) {
      const { createdBy: _, ...retained } = p;
      return [retained];
    }
    return [p];
  });
  addLeadingType(model, participants);
  checkProjectedLimit('maxNodes', limits.maxNodes, participants.length);
  return { model: { ...model, statements, participants, hasImplicitStarter }, source, emptyAfter };
}
