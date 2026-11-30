import { describe, expect, it } from 'vitest';
import type { EventRule } from '@github-stats-action/core';
import { dayAxis } from '../src/days';
import { dayEvents, eventsOn } from '../src/events';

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
