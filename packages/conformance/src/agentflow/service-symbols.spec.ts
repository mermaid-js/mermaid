import { describe, expect, it } from 'vitest';
import { createLanguageService, firstPartyFacets } from '@mermaid-js/language-service';
import { symbolsV12 } from '../symbols-capture.ts';
import { checkAgentflowSymbols } from './symbols-capture.ts';
import type { AgentflowSnapshot } from './v12.ts';

/**
 * The oracle expectations re-run through the language service for agentflow (language.md,
 * D99 suite 2, R-LANG-1, #549): names, rename and folding, checked against mermaid\@12's
 * `AgentFlowDB` as captured (`symbols-capture.ts`, D863, which lists the checks).
 *
 * The service loads the facet through the generated registry row (agentflow's manifest
 * `language` entry, #550).
 */
describe('agentflow definition, references, rename and folding through the service match v12', () => {
  it('over the corpus and the cases', async () => {
    const { problems, checked, names, renames, folds } = await checkAgentflowSymbols(
      symbolsV12<AgentflowSnapshot>('agentflow')
    );
    expect(problems).toEqual([]);
    // 390 sources, 1,133 names, 227 multi-line flow bodies (#549).
    expect(checked).toBeGreaterThan(350);
    expect(names).toBeGreaterThan(1000);
    expect(renames).toBe(names);
    expect(folds).toBeGreaterThan(200);
  }, 600_000);

  it('loads the facet from the generated registry (#550)', async () => {
    const service = createLanguageService();
    await service.preload({ types: ['agentflow'] });
    expect(firstPartyFacets.find((e) => e.type === 'agentflow')?.load).toBeTypeOf('function');
    expect(service.update('x:///a', 'agentflow-beta\n  a --> b\n').facet?.id).toBe('agentflow');
  });
});
