// The config's events on a README date chart: a dashed line at the event's day, its label on the rows above
// the plot. The placement is core's placeLabel, the same one the dashboard uses.

import { EVENT_TIER_HEIGHT, placeLabel, type EventRule, type LabelSpan } from '@github-stats-action/core';
import { esc, ink, px, svgText, textWidth, WIDTH, type Box, type Theme } from './svg';

/**
 * The marks of the events a chart shows: `xOf` gives an event's x from its date, or undefined when the chart
 * has no such day. An event without a free label row keeps its line, with the label in the tooltip.
 */
export function eventMarks(events: readonly EventRule[], xOf: (date: string) => number | undefined, box: Box, theme: Theme): string[] {
  const placed: LabelSpan[] = [];
  const c = ink(theme);
  // every event's x first, so each label can keep clear of the lines of the others
  const xs = events.map((event) => xOf(event.date));
  const shown = (x: number | undefined): x is number => x !== undefined && x >= box.left && x <= box.right;
  return events.flatMap((event, i) => {
    const x = xs[i];
    if (!shown(x)) return [];
    const lines = xs.filter((other, j): other is number => j !== i && shown(other));
    const spot = placeLabel(x, textWidth(event.label), placed, { left: 8, right: WIDTH - 8, lines });
    const rowY = box.top - 12 - (spot?.tier ?? 0) * EVENT_TIER_HEIGHT;
    return [
      `<line x1="${px(x)}" x2="${px(x)}" y1="${px(spot ? rowY - 4 : box.top)}" y2="${px(box.bottom)}" stroke="${c.muted}" stroke-width="1" stroke-dasharray="3 3"><title>${esc(`${event.date}: ${event.label}`)}</title></line>`,
      ...(spot ? [svgText({ x: spot.x, y: rowY, value: event.label, fill: c.secondary, anchor: spot.anchor })] : []),
    ];
  });
}
