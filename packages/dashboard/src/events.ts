// Event markers on the dashboard's date charts: a dashed line at each event's day, its label in rows above the
// plot. The rules and the label placement are core's (core/events), shared with the README SVGs.

import type { EventChart, EventRule } from '@github-stats-action/core';
import { EVENT_TIER_HEIGHT, placeLabel, visibleEvents, type LabelSpan } from '@github-stats-action/core/events';
import { longDate, type DayAxis } from './days';
import { introDelay } from './intro';
import { svgEl } from './svg';

/** The room above a plot for its two rows of event labels. */
export const EVENT_ROOM = 28;

/** The width of a label in px at the chart's 11px font, a little generous. */
export const labelWidth = (text: string): number => text.length * 6.5;

/** An event on a chart's day axis: its index there, and its config date and label. */
export interface DayEvent {
  index: number;
  date: string;
  label: string;
}

/** The config's events on `chart` that fall in days `first`..`last` of `axis`, in date order. */
export function dayEvents(events: readonly EventRule[] | undefined, chart: EventChart, axis: DayAxis, first: number, last: number): DayEvent[] {
  return visibleEvents(events, chart, axis.iso(first), axis.iso(last)).map((e) => ({
    index: axis.indexOf(Date.parse(`${e.date}T00:00:00Z`)),
    date: e.date,
    label: e.label,
  }));
}

/** The events on day `index`, for a tooltip. */
export function eventsOn(events: readonly DayEvent[] | undefined, index: number): DayEvent[] {
  return (events ?? []).filter((e) => e.index === index);
}

/** The events a sample `xs[k]` stands for: those whose nearest sample it is, within the samples' span. */
export function eventsNear(events: readonly DayEvent[] | undefined, xs: readonly number[], k: number): DayEvent[] {
  const first = xs[0] ?? 0;
  const last = xs[xs.length - 1] ?? first;
  return (events ?? []).filter((e) => e.index >= first && e.index <= last && nearestSample(xs, e.index) === k);
}

/** The index in `xs` nearest to `day`; a tie goes to the earlier sample. */
function nearestSample(xs: readonly number[], day: number): number {
  let k = 0;
  xs.forEach((x, j) => {
    if (Math.abs(x - day) < Math.abs(xs[k]! - day)) k = j;
  });
  return k;
}

/**
 * Draws the events whose day is within `a`..`b`: a dashed line from the plot's top (or the label's row) down to
 * `bottom`, and the label in the first free row. `taken` holds the spans already drawn on those rows.
 */
export function drawEvents(
  svg: SVGSVGElement,
  events: readonly DayEvent[],
  o: { x: (i: number) => number; a: number; b: number; top: number; bottom: number; width: number; taken?: LabelSpan[]; delay?: number },
): void {
  const placed = [...(o.taken ?? [])];
  const delay = o.delay !== undefined ? introDelay(o.delay) : {};
  const shown = events.filter((e) => e.index >= o.a && e.index <= o.b);
  // every drawn event's x first, so each label can keep clear of the lines of the others
  const xs = shown.map((e) => o.x(e.index));
  shown.forEach((e, i) => {
    const x = xs[i]!;
    const lines = xs.filter((_, j) => j !== i);
    const spot = placeLabel(x, labelWidth(e.label), placed, { left: 2, right: o.width - 2, lines });
    const rowY = o.top - 12 - (spot?.tier ?? 0) * EVENT_TIER_HEIGHT;
    const line = svgEl('line', { x1: x, x2: x, y1: spot ? rowY : o.top, y2: o.bottom, class: 'event late', ...delay }, svg);
    svgEl('title', {}, line).textContent = `${longDate(e.date)}: ${e.label}`;
    if (spot) svgEl('text', { x: spot.x, y: rowY + 4, class: 'ink late', 'text-anchor': spot.anchor, ...delay }, svg).textContent = e.label;
  });
}
