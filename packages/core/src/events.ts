// Event markers on the date charts, shared by the README SVGs and the dashboard. Browser-safe:
// the dashboard imports this module, so it takes only types from the config.

import type { EventChart, EventRule } from './config';

/** Rows of event labels above a chart's plot; past the last one a label is left to its line's tooltip. */
export const EVENT_TIERS = 2;
/** Pixels between two label rows. */
export const EVENT_TIER_HEIGHT = 14;

export interface LabelSpan {
  from: number;
  to: number;
  tier: number;
}

export interface LabelSpot {
  x: number;
  tier: number;
  anchor: 'start' | 'end';
}

/** The events a chart shows between `first` and `last` (YYYY-MM-DD, both inclusive), in config order. */
export function visibleEvents(
  events: readonly EventRule[] | undefined,
  chart: EventChart,
  first: string,
  last: string,
): EventRule[] {
  return (events ?? []).filter((e) => e.date >= first && e.date <= last && (!e.charts || e.charts.includes(chart)));
}

/** Pixels a label keeps clear of another event's line; that line's row isn't known yet, so it counts on every row. */
const LINE_CLEAR = 2;

/**
 * The first free spot for a label `width` px wide beside a line at `x`: right of the line, else left, on the
 * nearest row first. Pushes the span onto `placed`; undefined when every row is taken. `bounds.lines` holds the
 * x of the other events' lines, which the label must not cover.
 */
export function placeLabel(
  x: number,
  width: number,
  placed: LabelSpan[],
  bounds: { left: number; right: number; lines?: readonly number[] },
  tiers = EVENT_TIERS,
  offset = 6,
  gap = 8,
): LabelSpot | undefined {
  const lines = bounds.lines ?? [];
  for (let tier = 0; tier < tiers; tier++) {
    const options = [
      { x: x + offset, anchor: 'start' as const, from: x + offset, to: x + offset + width },
      { x: x - offset, anchor: 'end' as const, from: x - offset - width, to: x - offset },
    ];
    for (const option of options) {
      if (option.from < bounds.left || option.to > bounds.right) continue;
      if (lines.some((lx) => option.from - LINE_CLEAR <= lx && lx <= option.to + LINE_CLEAR)) continue;
      if (placed.some((p) => p.tier === tier && option.from < p.to + gap && p.from < option.to + gap)) continue;
      placed.push({ from: option.from, to: option.to, tier });
      return { x: option.x, tier, anchor: option.anchor };
    }
  }
  return undefined;
}
