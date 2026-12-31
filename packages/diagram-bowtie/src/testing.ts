import { createRenderHarness } from '@mermaid-js/shared/testing/render-harness';
import { bowtie } from './plugin.ts';

export const renderBowtieForTest = createRenderHarness(bowtie);
