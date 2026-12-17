import c4Db from '../c4Db.js';
// @ts-ignore: JISON doesn't support types
import c4 from './c4Diagram.jison';
import { setConfig } from '../../../config.js';

setConfig({
  securityLevel: 'strict',
});

describe('parsing a C4 diagram', function () {
  beforeEach(function () {
    c4.parser.yy = c4Db;
    c4.parser.yy.clear();
  });

  it('should handle a trailing whitespaces after statements', function () {
    const whitespace = ' ';
    const rendered = c4.parser.parse(`C4Context${whitespace}
title System Context diagram for Internet Banking System${whitespace}
Person(customerA, "Banking Customer A", "A customer of the bank, with personal bank accounts.")${whitespace}`);

    expect(rendered).toBe(true);
  });

  it('should handle parameter names that are keywords', function () {
    c4.parser.parse(`C4Context
title title
Person(Person, "Person", "Person")`);

    const yy = c4.parser.yy;
    expect(yy.getTitle()).toBe('title');

    const shapes = yy.getC4ShapeArray();
    expect(shapes.length).toBe(1);
    const onlyShape = shapes[0];

    expect(onlyShape.alias).toBe('Person');
    expect(onlyShape.descr.text).toBe('Person');
    expect(onlyShape.label.text).toBe('Person');
  });

  it('should allow a # in the title', function () {
    c4.parser.parse(`C4Context
title Relationship to a boundary (#4864)
Person(Person, "Person", "Person")`);

    expect(c4.parser.yy.getTitle()).toBe('Relationship to a boundary (#4864)');
  });

  it('should allow a # in the accDescription', function () {
    c4.parser.parse(`C4Context
accDescription Context diagram for issue #4864
Person(Person, "Person", "Person")`);

    expect(c4.parser.yy.getAccDescription()).toBe('Context diagram for issue #4864');
  });

  it('should send accTitle to the accessible title, not the visible one', function () {
    c4.parser.parse(`C4Context
accTitle: an accessible title
Person(Person, "Person", "Person")`);

    const yy = c4.parser.yy;
    expect(yy.getAccTitle()).toBe('an accessible title');
    expect(yy.getTitle()).toBe('');
  });

  it('should not keep the accessible title or description of the diagram before', function () {
    c4.parser.parse(`C4Context
accTitle: an accessible title
accDescr: an accessible description
Person(a, "A")`);
    c4.parser.yy.clear();
    c4.parser.parse(`C4Context
Person(b, "B")`);

    expect(c4.parser.yy.getAccTitle()).toBe('');
    expect(c4.parser.yy.getAccDescription()).toBe('');
  });

  it('should allow default in the parameters', function () {
    c4.parser.parse(`C4Context
Person(default, "default", "default")`);

    const yy = c4.parser.yy;

    const shapes = yy.getC4ShapeArray();
    expect(shapes.length).toBe(1);
    const onlyShape = shapes[0];

    expect(onlyShape.alias).toBe('default');
    expect(onlyShape.descr.text).toBe('default');
    expect(onlyShape.label.text).toBe('default');
  });
});
