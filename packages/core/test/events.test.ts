import { describe, expect, it } from 'vitest';
import { placeLabel, visibleEvents, type LabelSpan } from '../src/events';
import type { EventRule } from '../src/config';

describe('visibleEvents', () => {
  const events: EventRule[] = [
    { date: '2026-01-01', label: 'first' },
    { date: '2026-01-15', label: 'stars only', charts: ['stars'] },
    { date: '2026-02-01', label: 'last' },
    { date: '2026-03-01', label: 'outside' },
  ];

  it('keeps the events inside the window, both ends included', () => {
    expect(visibleEvents(events, 'downloads-total', '2026-01-01', '2026-02-01').map((e) => e.label)).toEqual(['first', 'last']);
  });

  it('keeps the events that name the chart, or name none', () => {
    expect(visibleEvents(events, 'npm-downloads', '2026-01-01', '2026-12-31').map((e) => e.label)).toEqual(['first', 'last', 'outside']);
    expect(visibleEvents(events, 'stars', '2026-01-01', '2026-12-31').map((e) => e.label)).toEqual(['first', 'stars only', 'last', 'outside']);
  });

  it('gives nothing without events', () => {
    expect(visibleEvents(undefined, 'stars', '2026-01-01', '2026-12-31')).toEqual([]);
  });
});

describe('placeLabel', () => {
  const bounds = { left: 8, right: 392 };

  it('puts the label right of its line', () => {
    expect(placeLabel(100, 50, [], bounds)).toEqual({ x: 106, tier: 0, anchor: 'start' });
  });

  it('puts the label left of its line near the right edge', () => {
    expect(placeLabel(380, 50, [], bounds)).toEqual({ x: 374, tier: 0, anchor: 'end' });
  });

  it('moves to the second row when the first is taken on both sides', () => {
    const placed: LabelSpan[] = [];
    expect(placeLabel(200, 50, placed, bounds)).toMatchObject({ tier: 0, anchor: 'start' });
    expect(placeLabel(200, 50, placed, bounds)).toMatchObject({ tier: 0, anchor: 'end' });
    expect(placeLabel(200, 50, placed, bounds)).toMatchObject({ tier: 1, anchor: 'start' });
  });

  it('gives nothing once every row is taken', () => {
    const placed: LabelSpan[] = [];
    for (let i = 0; i < 4; i++) expect(placeLabel(200, 50, placed, bounds)).toBeDefined();
    expect(placeLabel(200, 50, placed, bounds)).toBeUndefined();
  });

  it('places events on the same day one after another, right then left then the second row', () => {
    // each event's line is at x=300, so it lies under the labels of the others unless they keep clear of it
    const placed: LabelSpan[] = [];
    const lines = [300];
    expect(placeLabel(300, 50, placed, { ...bounds, lines })).toMatchObject({ tier: 0, anchor: 'start' });
    expect(placeLabel(300, 50, placed, { ...bounds, lines })).toMatchObject({ tier: 0, anchor: 'end' });
    expect(placeLabel(300, 50, placed, { ...bounds, lines })).toMatchObject({ tier: 1, anchor: 'start' });
  });

  it("keeps the label off another event's line, with 2px to spare", () => {
    // right of x=100 the label spans 106..156: a line at 150 is under it, one at 158 is too close to it
    expect(placeLabel(100, 50, [], { ...bounds, lines: [150] })).toEqual({ x: 94, tier: 0, anchor: 'end' });
    expect(placeLabel(100, 50, [], { ...bounds, lines: [158] })).toEqual({ x: 94, tier: 0, anchor: 'end' });
    expect(placeLabel(100, 50, [], { ...bounds, lines: [159] })).toEqual({ x: 106, tier: 0, anchor: 'start' });
  });

  it("keeps off another event's line on every row, since that line's row isn't known yet", () => {
    // both sides of x=100 are crossed by a line: 150 on the right, 42 on the left
    expect(placeLabel(100, 50, [], { ...bounds, lines: [150, 42] })).toBeUndefined();
  });
});
