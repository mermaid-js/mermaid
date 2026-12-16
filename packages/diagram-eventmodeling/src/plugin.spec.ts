import { describe, expect, it } from 'vitest';
import { eventmodeling } from './plugin.ts';
import { parseEventModel } from './parser/index.ts';

describe('eventmodeling plugin (spec #527 T4)', () => {
  it('is a custom-layout SVG plugin', () => {
    expect(eventmodeling.id).toBe('eventmodeling');
    expect(eventmodeling.layoutKind).toBe('custom');
    expect(eventmodeling.formats).toEqual(['svg', 'ascii']);
  });

  it('hands extensions no label text: data is plain, so `$$` loads no engine (D523, D176)', () => {
    const { model } = parseEventModel(
      'eventmodeling\ntf 01 cmd Pay { amount: $$x^2$$ }\ntf 02 evt Paid [[D]]\ndata D {\n  $$y$$\n}'
    );
    expect(model.frames.map((f) => f.data?.text ?? f.dataRef)).toEqual(['amount: $$x^2$$', 'D']);
    expect(eventmodeling.labels()).toEqual([]);
  });

  it('carries the eventmodeling section defaults, swimlane the layout (#611, D949)', () => {
    expect(eventmodeling.configDefaults).toEqual({
      layout: 'swimlane',
      useMaxWidth: true,
      padding: 30,
      rowHeight: 32,
    });
  });
});
