/**
 * Bridges documented Mermaid syntax to the equivalent ZenUML Core drawing
 * model. The original AST and diagnostic ranges remain those of the parser.
 */
import { LimitError } from '@mermaid-js/core/limits';
import {
  IMPLICIT_STARTER,
  type ZenumlLateAlias,
  type ZenumlModel,
  type ZenumlParticipant,
  type ZenumlStatement,
  type ZenumlSyncMessage,
} from '../model.ts';

interface Projection {
  readonly model: ZenumlModel;
  readonly source: ReadonlyMap<string, string>;
}

export function projectCoreCompatibility(model: ZenumlModel, maxEdges: number): Projection {
  const source = new Map<string, string>();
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
    if (stmt.kind === 'sync' || stmt.kind === 'create') {
      return [{ ...stmt, statements: project(stmt.statements, stmt.to) }];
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
  if (edges > maxEdges) {
    throw new LimitError(
      'maxEdges',
      maxEdges,
      edges,
      'Core compatibility exceeds the message limit.'
    );
  }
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
  return { model: { ...model, statements, participants, hasImplicitStarter }, source };
}
