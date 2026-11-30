import { describe, expect, it } from 'vitest';
import type { EventRule } from '@github-stats-action/core';
import { dayAxis } from '../src/days';
import { clampToAxis, dayEvents, eventsNear, eventsOn, type DayEvent } from '../src/events';

const events: EventRule[] = [
  { date: '2026-09-30', label: 'Before' },
  { date: '2026-10-14', label: 'Posted' },
  { date: '2026-10-20', label: 'Stars only', charts: ['stars'] },
];

describe('dayEvents', () => {
  it('places each event on its day of the axis, within the window and the chart', () => {
    const axis = dayAxis('2026-10-01');
    expect(dayEvents(events, 'downloads-per-day', axis, 0, 20)).toEqual([{ index: 13, date: '2026-10-14', label: 'Posted' }]);
  });

  it('includes both ends of the window', () => {
    const axis = dayAxis('2026-10-01');
    expect(dayEvents(events, 'downloads-per-day', axis, 13, 13)).toHaveLength(1);
    expect(dayEvents(events, 'downloads-per-day', axis, 14, 20)).toEqual([]);
  });

  it('applies each event\'s charts, leaving out the rest', () => {
    const axis = dayAxis('2026-10-01');
    expect(dayEvents(events, 'stars', axis, 0, 20).map((e) => e.label)).toEqual(['Posted', 'Stars only']);
  });

  it('is empty without events', () => {
    expect(dayEvents(undefined, 'stars', dayAxis('2026-10-01'), 0, 20)).toEqual([]);
  });
});

describe('eventsOn', () => {
  it('returns the events on one index', () => {
    const shown = dayEvents(events, 'stars', dayAxis('2026-10-01'), 0, 20);
    expect(eventsOn(shown, 13).map((e) => e.label)).toEqual(['Posted']);
    expect(eventsOn(shown, 14)).toEqual([]);
    expect(eventsOn(undefined, 0)).toEqual([]);
  });
});

describe('eventsNear', () => {
  it('gives each event to its nearest sample, a tie to the earlier one, and drops those outside the samples', () => {
    const xs = [0, 10, 20];
    const at = (index: number, label: string): DayEvent => ({ index, date: '2026-10-01', label });
    const list = [at(-1, 'before'), at(4, 'a'), at(5, 'b'), at(6, 'c'), at(20, 'd'), at(25, 'after')];
    expect(eventsNear(list, xs, 0).map((e) => e.label)).toEqual(['a', 'b']);
    expect(eventsNear(list, xs, 1).map((e) => e.label)).toEqual(['c']);
    expect(eventsNear(list, xs, 2).map((e) => e.label)).toEqual(['d']);
    expect(eventsNear(undefined, xs, 0)).toEqual([]);
  });
});

describe('clampToAxis', () => {
  it('moves events before day 0 onto day 0 and keeps the rest on their own day', () => {
    const list: DayEvent[] = [
      { index: -2, date: '2026-09-27', label: 'before' },
      { index: 0, date: '2026-09-29', label: 'first' },
      { index: 6, date: '2026-10-05', label: 'later' },
    ];
    expect(clampToAxis(list).map((e) => [e.label, e.index])).toEqual([['before', 0], ['first', 0], ['later', 6]]);
  });
});
