import { describe, expect, it } from 'vitest';
import { placeEvents, placeLabel, visibleEvents, type LabelSpan } from '../src/events';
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
});

describe('placeEvents', () => {
  const bounds = { left: 8, right: 392 };

  it('places events on the same day one after another, right then left then the second row', () => {
    const spots = placeEvents(
      [300, 300, 300].map((x) => ({ x, width: 50 })),
      bounds,
    );
    expect(spots).toEqual([
      { x: 306, tier: 0, anchor: 'start' },
      { x: 294, tier: 0, anchor: 'end' },
      { x: 306, tier: 1, anchor: 'start' },
    ]);
  });

  it("gives an event without a label no line to block the others", () => {
    // the first label is too wide for either side, so its line stays at the plot's top and crosses nothing
    expect(placeEvents([{ x: 150, width: 1000 }, { x: 100, width: 50 }], bounds)).toEqual([undefined, { x: 106, tier: 0, anchor: 'start' }]);
  });

  it('keeps a labelled line off its own row only', () => {
    // the line at 150 runs through row 0, so the label at 100 keeps off it there, but its row 1 is clear; the line at 42 blocks the left side of row 0
    const spots = placeEvents([{ x: 150, width: 10 }, { x: 42, width: 10 }, { x: 100, width: 50 }], bounds);
    expect(spots).toEqual([
      { x: 156, tier: 0, anchor: 'start' },
      { x: 48, tier: 0, anchor: 'start' },
      { x: 106, tier: 1, anchor: 'start' },
    ]);
  });

  it("keeps a line from running up through a label on a lower row", () => {
    // the label at 100 covers 106..156 on row 0, and the line at 130 runs through it on either row
    expect(placeEvents([{ x: 100, width: 50 }, { x: 130, width: 20 }], bounds)).toEqual([{ x: 106, tier: 0, anchor: 'start' }, undefined]);
  });

  it('keeps labels off a span drawn without a line, such as a marker', () => {
    const taken: LabelSpan[] = [{ from: 90, to: 130, tier: 0 }];
    expect(placeEvents([{ x: 100, width: 30 }], bounds, taken)).toEqual([undefined]);
    expect(placeEvents([{ x: 200, width: 30 }], bounds, taken)).toEqual([{ x: 206, tier: 0, anchor: 'start' }]);
  });
});
