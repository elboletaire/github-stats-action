// The config's events on a README date chart: a dashed line at the event's day, its label on the rows above
// the plot. The placement is core's placeEvents, the same one the dashboard uses.

import { EVENT_TIER_HEIGHT, placeEvents, type EventRule } from '@github-stats-action/core';
import { esc, ink, px, svgText, textWidth, WIDTH, type Box, type Theme } from './svg';

/**
 * The marks of the events a chart shows: `xOf` gives an event's x from its date, or undefined when the chart
 * has no such day. An event without a free label row keeps its line, with the label in the tooltip.
 */
export function eventMarks(events: readonly EventRule[], xOf: (date: string) => number | undefined, box: Box, theme: Theme): string[] {
  const c = ink(theme);
  const shown = events.flatMap((event) => {
    const x = xOf(event.date);
    return x !== undefined && x >= box.left && x <= box.right ? [{ event, x }] : [];
  });
  const spots = placeEvents(
    shown.map(({ event, x }) => ({ x, width: textWidth(event.label) })),
    { left: 8, right: WIDTH - 8 },
  );
  return shown.flatMap(({ event, x }, i) => {
    const spot = spots[i];
    const rowY = box.top - 12 - (spot?.tier ?? 0) * EVENT_TIER_HEIGHT;
    return [
      `<line x1="${px(x)}" x2="${px(x)}" y1="${px(spot ? rowY - 4 : box.top)}" y2="${px(box.bottom)}" stroke="${c.muted}" stroke-width="1" stroke-dasharray="3 3"><title>${esc(`${event.date}: ${event.label}`)}</title></line>`,
      ...(spot ? [svgText({ x: spot.x, y: rowY, value: event.label, fill: c.secondary, anchor: spot.anchor })] : []),
    ];
  });
}
