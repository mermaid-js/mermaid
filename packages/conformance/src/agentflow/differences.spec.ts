import { describe, expect, it } from 'vitest';
import { parseAgentflow } from '@mermaid-js/diagram-agentflow/testing';
import { capturedV12, loadCapture } from '../capture/reader.ts';
import { DIFFERENCES, differenceItem } from './differences.ts';
import { agentflowV13Snapshot } from './v13.ts';

/**
 * Agentflow's listed differences that the parity snapshot does not see, because the model is
 * v12's and only a diagnostic differs (`differences.ts`, spec #523). v12's verdict and model are
 * read from the capture (D863).
 */
const capture = loadCapture('agentflow');

describe('agentflow differences in diagnostics only (spec #523)', () => {
  it.each(DIFFERENCES)('$id', ({ source, codes }) => {
    const v12 = capturedV12(capture, differenceItem(source), 'agentflow');
    expect(v12.accepted).toBe(true);
    const result = parseAgentflow(source);
    expect(result.diagnostics.map((d) => d.code)).toEqual(codes);
    expect(result.diagnostics.every((d) => d.severity === 'warning')).toBe(true);
    if (v12.accepted) {
      expect(v12.model).toBeDefined();
      expect(agentflowV13Snapshot(result.model)).toEqual(v12.model);
    }
  });
});
