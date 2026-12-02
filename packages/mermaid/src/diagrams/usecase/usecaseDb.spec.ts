import { beforeEach, describe, expect, it } from 'vitest';
import { getConfig, setSiteConfig } from '../../config.js';
import { db } from './usecaseDb.js';
import { ARROW_TYPE } from './usecaseTypes.js';
import type { GraphAST, UsecaseFields } from './usecaseTypes.js';

const ast = (source: string): GraphAST => ({
  version: 1,
  diagramType: 'usecase',
  source,
  header: { keyword: 'usecase', direction: 'LR', span: [0, 12] },
  nodes: {},
  edges: [],
  groups: {},
  classDefs: {},
  statements: [],
});

describe('usecase database', () => {
  beforeEach(() => db.clear());

  it('atomically replaces committed state with a detached model', () => {
    const first = db.createModel();
    first.actors.set('User', {
      id: 'User',
      label: 'User',
      labelType: 'text',
      type: 'normal',
      business: false,
      classes: [],
      styles: [],
    });
    first.notes.set('note_0', {
      id: 'note_0',
      target: 'User',
      label: 'First note',
      labelType: 'text',
    });
    first.notes.set('note_1', {
      id: 'note_1',
      target: 'User',
      label: 'Second note',
      labelType: 'markdown',
    });
    first.jsonNodes.set('Payload', {
      id: 'Payload',
      value: { second: 2, first: 1 },
      propertyOrder: { '': ['second', 'first'] },
      classes: ['payload'],
      styles: [],
    });
    first.relationships.push({
      id: 'edge',
      explicitId: true,
      source: 'User',
      target: 'User',
      type: 'association',
      arrowType: ARROW_TYPE.LINE_SOLID,
      minlen: 2,
      classes: ['important'],
      styles: ['stroke:#f00'],
      animate: true,
      animation: 'fast',
    });
    first.ast = ast('usecase-beta\nactor User');

    db.commit(first);
    first.actors.get('User')!.label = 'mutated draft';
    first.notes.clear();
    first.relationships.length = 0;

    expect(db.getActor('User')?.label).toBe('User');
    expect([...db.getNotes().keys()]).toEqual(['note_0', 'note_1']);
    expect([...db.getJsonNodes().keys()]).toEqual(['Payload']);
    expect(db.getRelationships()).toHaveLength(1);
    expect(db.getAST()?.source).toBe('usecase-beta\nactor User');

    const replacement = db.createModel();
    replacement.useCases.set('Login', {
      id: 'Login',
      label: 'Sign in',
      labelType: 'text',
      shape: 'ellipse',
      business: false,
      classes: [],
      styles: [],
    });
    db.commit(replacement);

    expect([...db.getActors()]).toEqual([]);
    expect([...db.getUseCases().keys()]).toEqual(['Login']);
    expect([...db.getNotes()]).toEqual([]);
    expect([...db.getJsonNodes()]).toEqual([]);
    expect(db.getRelationships()).toEqual([]);
    expect(db.getAST()).toBeUndefined();
  });

  it('keeps the previous commit when a replacement is incomplete', () => {
    const committed = db.createModel();
    committed.actors.set('User', {
      id: 'User',
      label: 'User',
      labelType: 'text',
      type: 'normal',
      business: false,
      classes: [],
      styles: [],
    });
    db.commit(committed);

    const incomplete = { ...db.createModel(), notes: undefined } as unknown as UsecaseFields;
    expect(() => db.commit(incomplete)).toThrow('Cannot commit an incomplete usecase model');
    expect([...db.getActors().keys()]).toEqual(['User']);
  });

  it('clears every collection, counter, AST, direction, config, title, and accessibility field', () => {
    const model = db.createModel();
    model.relationshipCounter = 4;
    model.noteCounter = 3;
    model.direction = 'RL';
    model.classDefs.set('important', { id: 'important', styles: ['fill:red'] });
    model.symbols.set('edge', 'edge');
    model.notes.set('note_0', {
      id: 'note_0',
      target: 'User',
      label: 'note',
      labelType: 'text',
    });
    model.jsonNodes.set('Payload', {
      id: 'Payload',
      value: {},
      propertyOrder: { '': [] },
      classes: [],
      styles: [],
    });
    model.ast = ast('usecase-beta');
    db.commit(model);
    db.setDiagramTitle?.('Title');
    db.setAccTitle?.('Accessible title');
    db.setAccDescription?.('Accessible description');

    db.clear();

    const reset = db.createModel();
    expect(db.getActors().size).toBe(0);
    expect(db.getUseCases().size).toBe(0);
    expect(db.getSystemBoundaries().size).toBe(0);
    expect(db.getRelationships()).toHaveLength(0);
    expect(db.getNotes().size).toBe(0);
    expect(db.getJsonNodes().size).toBe(0);
    expect(db.getClassDefs().size).toBe(0);
    expect(db.getDirection()).toBe('LR');
    expect(db.getAST()).toBeUndefined();
    expect(db.getDiagramTitle?.()).toBe('');
    expect(db.getAccTitle?.()).toBe('');
    expect(db.getAccDescription?.()).toBe('');
    expect(reset.relationshipCounter).toBe(0);
    expect(reset.noteCounter).toBe(0);
    expect(reset.symbols.size).toBe(0);
    expect(db.getConfig()).toEqual(reset.config);
  });

  it('gives oval use cases extra label clearance over rectangular use cases', () => {
    const model = db.createModel();
    model.useCases.set('Browse', {
      id: 'Browse',
      label: 'Browse catalog',
      labelType: 'text',
      shape: 'ellipse',
      business: false,
      classes: [],
      styles: [],
    });
    model.useCases.set('Manage', {
      id: 'Manage',
      label: 'Manage catalog',
      labelType: 'text',
      shape: 'rect',
      business: false,
      classes: [],
      styles: [],
    });
    db.commit(model);

    const nodes = new Map(db.getData().nodes.map((node) => [node.id, node]));
    expect(nodes.get('Browse')?.padding).toBe(20);
    expect(nodes.get('Manage')?.padding).toBe(10);
  });

  const commitLinkedModel = (): void => {
    const model = db.createModel();
    model.actors.set('User', {
      id: 'User',
      label: 'User',
      labelType: 'text',
      type: 'normal',
      business: false,
      link: 'javascript:alert(1)',
      classes: [],
      styles: [],
    });
    model.useCases.set('Login', {
      id: 'Login',
      label: 'Sign in',
      labelType: 'text',
      shape: 'ellipse',
      business: false,
      link: './login.md',
      linkTarget: '_blank',
      classes: [],
      styles: [],
    });
    model.useCases.set('Logout', {
      id: 'Logout',
      label: 'Sign out',
      labelType: 'text',
      shape: 'ellipse',
      business: false,
      classes: [],
      styles: [],
    });
    db.commit(model);
  };

  it('hands click links to the layout nodes, sanitizing the URL unless security is loose', () => {
    commitLinkedModel();
    try {
      expect(getConfig().securityLevel).toBe('strict');
      const strict = new Map(db.getData().nodes.map((node) => [node.id, node]));
      expect(strict.get('User')?.link).toBe('about:blank');
      expect(strict.get('User')).not.toHaveProperty('linkTarget');
      expect(strict.get('Login')).toMatchObject({ link: './login.md', linkTarget: '_blank' });
      expect(strict.get('Logout')).not.toHaveProperty('link');
      expect(strict.get('Logout')).not.toHaveProperty('linkTarget');

      // `securityLevel` is a secure key, so only the site configuration may change it.
      setSiteConfig({ securityLevel: 'loose' });
      const loose = new Map(db.getData().nodes.map((node) => [node.id, node]));
      expect(loose.get('User')?.link).toBe('javascript:alert(1)');
      expect(loose.get('Login')).toMatchObject({ link: './login.md', linkTarget: '_blank' });
    } finally {
      setSiteConfig({});
    }
  });
});
