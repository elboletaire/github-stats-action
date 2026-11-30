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
  /** The x of the line this label belongs to; absent for a label drawn without one. */
  x?: number;
}

export interface LabelSpot {
  x: number;
  tier: number;
  anchor: 'start' | 'end';
}

/** The events a chart shows between `first` and `last` (YYYY-MM-DD, both inclusive), in the order given (the config sorts them by date, same-day events in config order). */
export function visibleEvents(
  events: readonly EventRule[] | undefined,
  chart: EventChart,
  first: string,
  last: string,
): EventRule[] {
  return (events ?? []).filter((e) => e.date >= first && e.date <= last && (!e.charts || e.charts.includes(chart)));
}

/** Pixels a label keeps clear of a line, on each side. */
const LINE_CLEAR = 2;

const within = (at: number, from: number, to: number): boolean => from - LINE_CLEAR <= at && at <= to + LINE_CLEAR;

/**
 * The first free spot for a label `width` px wide beside a line at `x`: right of the line, else left, on the
 * nearest row first. Pushes the span onto `placed`; undefined when every row is taken.
 */
export function placeLabel(
  x: number,
  width: number,
  placed: LabelSpan[],
  bounds: { left: number; right: number },
  tiers = EVENT_TIERS,
  offset = 6,
  gap = 8,
): LabelSpot | undefined {
  for (let tier = 0; tier < tiers; tier++) {
    const options = [
      { x: x + offset, anchor: 'start' as const, from: x + offset, to: x + offset + width },
      { x: x - offset, anchor: 'end' as const, from: x - offset - width, to: x - offset },
    ];
    for (const option of options) {
      if (option.from < bounds.left || option.to > bounds.right) continue;
      const clear = placed.every((p) => {
        // a placed line runs down through the rows below its own, so this label can't cover it there
        if (p.x !== undefined && p.tier >= tier && within(p.x, option.from, option.to)) return false;
        // this label's line runs down through the rows below its own, so no placed label there can be under it
        if (p.tier <= tier && within(x, p.from, p.to)) return false;
        return !(p.tier === tier && option.from < p.to + gap && p.from < option.to + gap);
      });
      if (!clear) continue;
      placed.push({ from: option.from, to: option.to, tier, x });
      return { x: option.x, tier, anchor: option.anchor };
    }
  }
  return undefined;
}

/**
 * Places the labels of events at `items` in the order given, each with `placeLabel`. `taken` holds the spans
 * already drawn on the rows, which the labels keep clear of. Undefined for an event with no free spot.
 */
export function placeEvents(
  items: readonly { x: number; width: number }[],
  bounds: { left: number; right: number },
  taken: readonly LabelSpan[] = [],
): (LabelSpot | undefined)[] {
  const placed = [...taken];
  return items.map((item) => placeLabel(item.x, item.width, placed, bounds));
}
