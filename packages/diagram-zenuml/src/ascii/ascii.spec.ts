import { describe, expect, it } from 'vitest';
import type { TextRenderContext, Warning } from '@mermaid-js/core';
import { cellMeasurer } from '@mermaid-js/core/ascii';
import { cellProfile, pxProfile } from '@mermaid-js/core/layout';
import { preprocess } from '@mermaid-js/core/preprocess';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import {
  selfLaidOut,
  testConfig,
  testRenderContext,
} from '@mermaid-js/shared/testing/test-context';
import { ascii, layoutAscii } from '../ascii.ts';
import { layoutZenuml } from '../layout/index.ts';
import { parseZenuml } from '../parser/index.ts';
import { zenuml } from '../plugin.ts';

interface RenderAsciiOptions {
  readonly charset?: 'unicode' | 'ascii';
  readonly padding?: 'compact' | 'roomy';
  readonly maxWidth?: number;
  readonly zenuml?: Readonly<Record<string, unknown>>;
  readonly markdownAlwaysOn?: boolean;
  readonly markdownStrings?: boolean;
  readonly forcePxLayout?: boolean;
}

interface RenderAsciiResult {
  readonly text: string;
  readonly warnings: readonly Warning[];
}

async function renderAscii(
  src: string,
  options: RenderAsciiOptions = {}
): Promise<RenderAsciiResult> {
  const pre = preprocess(src);
  const { model, ast, diagnostics } = parseZenuml(src, { preprocessed: pre });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);

  const warnings: Warning[] = [];
  const warn = (w: Warning): void => void warnings.push(w);
  const integrator: Record<string, unknown> = {
    ascii: {
      ...(options.charset ? { charset: options.charset } : {}),
      ...(options.padding ? { padding: options.padding } : {}),
      ...(options.maxWidth !== undefined ? { maxWidth: options.maxWidth } : {}),
    },
    ...(options.zenuml ? { zenuml: options.zenuml } : {}),
    ...(options.markdownAlwaysOn !== undefined
      ? { markdownAlwaysOn: options.markdownAlwaysOn }
      : {}),
    ...(options.markdownStrings !== undefined ? { markdownStrings: options.markdownStrings } : {}),
  };

  const cfg = testConfig('zenuml', pre, integrator, warn, { zenuml: zenuml.configDefaults });
  const theme = createTheme(await loadTheme('redux-color'), { diagram: zenuml.theme });
  const padding = options.padding ?? 'compact';
  const base = testRenderContext(cfg, theme, {
    warn,
    layout: selfLaidOut('zenuml'),
    measurer: options.forcePxLayout ? tableMeasurer : cellMeasurer,
  });
  const ctx: TextRenderContext = {
    ...base,
    units: options.forcePxLayout ? pxProfile : cellProfile(padding),
    ...(pre.frontMatter?.title ? { title: pre.frontMatter.title } : {}),
    ast,
  };

  const laid = options.forcePxLayout ? layoutZenuml(model, ctx) : layoutAscii(model, ctx);
  const text = ascii(model, laid, ctx);
  return { text, warnings };
}

function assertCleanText(out: string): void {
  expect(out).not.toContain('\r');
  for (const line of out.split('\n')) {
    expect(line).toBe(line.trimEnd());
  }
}

const BASIC_FIXTURE = `---
description: >-
  Basic ZenUML sequence diagram exercising nested method-call blocks, an
  if-conditional message, and a self-call within the innermost block.
---
zenuml
  A.method() {
  if(x) {
    B.method() {
      selfCall() { return X }
    }
  }
  }`;

describe('ZenUML ASCII output', () => {
  it('renders basic-zen-uml-diagram.mmd in unicode and ascii charsets', async () => {
    const uni = await renderAscii(BASIC_FIXTURE, { charset: 'unicode' });
    assertCleanText(uni.text);
    expect(uni.warnings).toEqual([]);
    expect(uni.text).toContain('●');
    expect(uni.text).toContain('A');
    expect(uni.text).toContain('B');
    expect(uni.text).toContain('method()');
    expect(uni.text).toContain('alt [x]');
    expect(uni.text).toContain('selfCall()');
    expect(uni.text).toContain('X');
    expect(uni.text).toContain('►');
    expect(uni.text).toContain('◄');
    expect(uni.text).toContain('┃');
    expect(uni.text).toContain('┆');

    const asc = await renderAscii(BASIC_FIXTURE, { charset: 'ascii' });
    assertCleanText(asc.text);
    expect(asc.warnings).toEqual([]);
    expect(asc.text).toContain('*');
    expect(asc.text).toContain('alt [x]');
    expect(asc.text).toContain('selfCall()');
    expect(asc.text).toContain('>');
    expect(asc.text).toContain('<');
    expect(asc.text).toContain('I');
    expect(asc.text).toContain(':');
    expect(/^[\x20-\x7e\n]*$/u.test(asc.text)).toBe(true);
  });

  it('re-runs cell layout when given a px-unit layout', async () => {
    const direct = await renderAscii(BASIC_FIXTURE);
    const fromPx = await renderAscii(BASIC_FIXTURE, { forcePxLayout: true });
    expect(fromPx.text).toBe(direct.text);
  });

  it('supports compact and roomy padding profiles', async () => {
    const src = `zenuml
      @Starter Client
      Client->Server: ping
      Server-->Client: pong`;
    const compact = await renderAscii(src, { padding: 'compact' });
    const roomy = await renderAscii(src, { padding: 'roomy' });
    assertCleanText(compact.text);
    assertCleanText(roomy.text);
    expect(compact.text).toContain('Client');
    expect(compact.text).toContain('Server');
    expect(roomy.text).toContain('ping');
    expect(roomy.text).toContain('pong');
  });

  it('renders implicit starter vs explicit @Starter cleanly', async () => {
    const implicit = await renderAscii(`zenuml\n  Service.call()`, { charset: 'unicode' });
    expect(implicit.text).toContain('●');
    expect(implicit.text).toContain('Service');
    expect(implicit.text).toContain('call()');

    const explicit = await renderAscii(`zenuml\n  @Starter Client\n  Service.call()`, {
      charset: 'unicode',
    });
    expect(explicit.text).not.toContain('●');
    expect(explicit.text).toContain('Client');
    expect(explicit.text).toContain('Service');
    expect(explicit.text).toContain('call()');
  });

  it('renders nested sync calls, self-calls, async messages, returns, and implicit assignment returns', async () => {
    const src = `zenuml
      @Starter Client
      res = API.request(id) {
        validate()
        Worker->Logger: audit
        return ok
      }
      String out = API.format(res)`;
    const { text, warnings } = await renderAscii(src);
    assertCleanText(text);
    expect(warnings).toEqual([]);
    expect(text).toContain('request(id)');
    expect(text).toContain('validate()');
    expect(text).toContain('audit');
    expect(text).toContain('ok');
    expect(text).toContain('format(res)');
    expect(text).toContain('String out');
    expect(text).toContain('►');
    expect(text).toContain(')');
    expect(text).toContain('(');
    expect(text).toContain('┄');
  });

  it('renders mid-diagram creation with new', async () => {
    const src = `zenuml
      @Starter Client
      Client.start() {
        worker = new Worker(42) {
          boot()
        }
      }`;
    const { text, warnings } = await renderAscii(src);
    assertCleanText(text);
    expect(warnings).toEqual([]);
    expect(text).toContain('Client');
    expect(text).toContain('Worker');
    expect(text).toContain('new Worker(42)');
    expect(text).toContain('boot()');
    expect(text).toContain('worker');
  });

  it('renders if / else if / else, while / loop, opt, par, try / catch / finally, critical, and section', async () => {
    const src = `zenuml
      @Starter S
      if(cond1) {
        A.first()
      } else if(cond2) {
        B.second()
      } else {
        C.third()
      }
      while(running) {
        A.tick()
      }
      opt {
        A.maybe()
      }
      par {
        A.left()
        B.right()
      }
      try {
        A.risk()
      } catch(Err) {
        B.handle()
      } finally {
        C.clean()
      }
      critical(lock) {
        A.commit()
      }
      section "Phase 1" {
        B.done()
      }`;
    const { text, warnings } = await renderAscii(src);
    assertCleanText(text);
    expect(warnings).toEqual([]);
    expect(text).toContain('alt [cond1]');
    expect(text).toContain('[else if cond2]');
    expect(text).toContain('[else]');
    expect(text).toContain('loop [running]');
    expect(text).toContain('opt');
    expect(text).toContain('par');
    expect(text).toContain('try');
    expect(text).toContain('[catch Err]');
    expect(text).toContain('[finally]');
    expect(text).toContain('critical [lock]');
    expect(text).toContain('section [Phase 1]');
  });

  it('renders groups, comments, dividers, refs, and title', async () => {
    const src = `zenuml
      title Order Processing
      @Actor User
      group Backend {
        OrderService
        @Database OrdersDB
      }
      // Create a new order
      OrderService.create() {
        OrdersDB.save()
      }
      == Settlement ==
      ref(OrderService, OrdersDB) "Billing flow"`;
    const { text, warnings } = await renderAscii(src);
    assertCleanText(text);
    expect(warnings).toEqual([]);
    const lines = text.split('\n');
    expect(lines[0]!.trim()).toBe('Order Processing');
    expect(text).toContain('Backend');
    expect(text).toContain('╭');
    expect(text).toContain('╒');
    expect(text).toContain('Create a new order');
    expect(text).toContain('Settlement');
    expect(text).toContain('═');
    expect(text).toContain('ref');
    expect(text).toContain('Billing flow');
  });

  it('renders front-matter title when no body title statement exists', async () => {
    const src = `---
title: Front Matter Title
---
zenuml
  @Starter A
  A->B: hi`;
    const { text } = await renderAscii(src);
    assertCleanText(text);
    expect(text.split('\n')[0]!.trim()).toBe('Front Matter Title');
    expect(text).toContain('hi');
  });

  it('supports mirrorActors and showSequenceNumbers', async () => {
    const src = `zenuml
      @Starter Alice
      Bob
      Alice->Bob: hello
      Bob-->Alice: world`;
    const plain = await renderAscii(src);
    const enhanced = await renderAscii(src, {
      zenuml: { mirrorActors: true, showSequenceNumbers: true },
    });
    assertCleanText(enhanced.text);
    expect(enhanced.text.split('\n').length).toBeGreaterThan(plain.text.split('\n').length);
    const aliceCount = enhanced.text.split('Alice').length - 1;
    const bobCount = enhanced.text.split('Bob').length - 1;
    expect(aliceCount).toBe(2);
    expect(bobCount).toBe(2);
    expect(enhanced.text).toContain('1. hello');
    expect(enhanced.text).toContain('2. world');
  });

  it('emits ASCII_DROPPED warnings for colours, markdown emphasis, and accessibility', async () => {
    const src = `zenuml
      accTitle: Checkout flow
      accDescr: Describes payment steps
      group Core #FAFAFA {
        @Actor Alice #E0F7FA
      }
      Bob
      // **Important** note
      Alice->Bob: \`*hello*\``;
    const { text, warnings } = await renderAscii(src, {
      markdownAlwaysOn: true,
      markdownStrings: true,
    });
    assertCleanText(text);

    const dropped = warnings.filter((w) => w.code === 'ASCII_DROPPED');
    const features = dropped.map((w) => (w as { feature: string }).feature);
    expect(features).toEqual(['style', 'emphasis', 'accessibility']);

    const styleW = dropped[0] as { astIds: readonly string[] };
    expect(styleW.astIds).toContain('p:Alice');
    expect(styleW.astIds).toContain('g:1');

    const accW = dropped[2] as { astIds: readonly string[] };
    expect(accW.astIds.length).toBeGreaterThanOrEqual(2);
  });

  it('emits ASCII_SHAPE warning only for participant kinds without distinct text forms', async () => {
    const src = `zenuml
      @Actor User
      @Database DB
      @Boundary Gate
      @Control Ctrl
      @Entity Record
      @Collections Items
      @Queue Jobs
      @Cloud CDN
      User->DB: read`;
    const { text, warnings } = await renderAscii(src);
    assertCleanText(text);

    const shapeWarnings = warnings.filter((w) => w.code === 'ASCII_SHAPE');
    expect(shapeWarnings).toHaveLength(1);
    const w = shapeWarnings[0] as { shapes: readonly string[]; astIds: readonly string[] };
    expect(w.shapes).toEqual(['boundary', 'control', 'entity', 'collections', 'queue', 'cloud']);
    expect(w.astIds).toEqual(['p:Gate', 'p:Ctrl', 'p:Record', 'p:Items', 'p:Jobs', 'p:CDN']);
  });

  it('handles an empty diagram cleanly', async () => {
    const { text, warnings } = await renderAscii('zenuml\n');
    expect(text).toBe('');
    expect(warnings).toEqual([]);
  });

  it('is byte-deterministic across repeated runs', async () => {
    const first = await renderAscii(BASIC_FIXTURE, {
      charset: 'unicode',
      zenuml: { mirrorActors: true, showSequenceNumbers: true },
    });
    const second = await renderAscii(BASIC_FIXTURE, {
      charset: 'unicode',
      zenuml: { mirrorActors: true, showSequenceNumbers: true },
    });
    expect(second.text).toBe(first.text);
    expect(second.warnings).toEqual(first.warnings);
  });
});
