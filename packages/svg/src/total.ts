// Total downloads over time: each group's running total of release downloads by day, dashed where estimated
// (up to the first snapshot), with a ring where one group overtakes another. The window cuts the running totals,
// so its lines start at the count reached by its first day, on a value axis from zero.

import type { Dataset } from '@github-stats-action/core';
import { TYPE, animates, cumulativeDownloads, visibleEvents, windowOf } from '@github-stats-action/core';
import {
  areaGradient,
  compact,
  dayLabel,
  dayOf,
  emptyNote,
  endDot,
  esc,
  finite,
  heading,
  ink,
  niceTicks,
  PAD,
  PLOT_LEFT,
  plotTop,
  px,
  seriesColor,
  showTitle,
  svgDocument,
  svgText,
  textWidth,
  timeAxis,
  timeLabel,
  valueAxis,
  WIDTH,
  xLabels,
  type Box,
  type Key,
  type Theme,
} from './svg';
import { eventMarks } from './events';
import { LATE_MS, animated } from './motion';
import { windowDays, windowSet } from './window';

const title = 'Total downloads over time';
const boxOf = (titled: boolean, labelled = false): Box => ({ left: PLOT_LEFT, right: WIDTH - PAD, top: plotTop(titled, labelled), bottom: 252 });

/** Hover zones along the lines: about this many, spread over the window's days. */
const SAMPLES = 30;
/** Rings at the latest crossings in the window; the earlier ones are only in the data. */
const CROSSING_MAX = 5;
/** End labels are kept this far apart vertically. */
const LABEL_STEP = 13;
/** A path stays within this many pixels of every point it leaves out. */
const STRAIGHT_PX = 0.1;

/** The hint kept when titles are hidden: short, so it clears the legend. */
const MIXED_HINT = 'Cumulative, dashed estimated';
const MEASURED_HINT = 'Cumulative, measured';
const ESTIMATED_HINT = 'Cumulative, estimated';

/** A whole count with thousands separators, for tooltips and the description. */
const exact = (v: number): string => Math.round(finite(v)).toLocaleString('en-US');

export function downloadsTotalChart(all: Dataset, theme: Theme): string {
  const series = cumulativeDownloads(all);
  const titled = showTitle(all, 'downloads-total');
  const keys: Key[] = all.groups.map((g) => ({ label: g.label, color: seriesColor(theme, g.color) }));
  const count = Object.values(series.groups)[0]?.length ?? 0;
  const w = windowOf(all, 'downloads-total');
  const span = w ? windowDays(series, w) : count > 0 ? { from: 0, to: count - 1 } : undefined;
  const lines = span
    ? all.groups.map((g) => ({ name: g.name, label: g.label, color: seriesColor(theme, g.color), values: (series.groups[g.name] ?? []).slice(span.from, span.to + 1) }))
    : [];
  const peak = Math.max(0, ...lines.flatMap((l) => l.values));

  if (!span || peak === 0) {
    const message = windowSet(all, 'downloads-total') ? 'No downloads in this window' : 'No downloads yet';
    return svgDocument(theme, title, `${title}: ${message.toLowerCase()}.`, [
      ...heading(title, 'Cumulative by group', theme, keys, titled, 'Cumulative'),
      emptyNote(message, boxOf(titled), theme),
    ]);
  }

  const { from, to } = span;
  const n = to - from + 1;
  const first = dayOf(series.start) + from;
  const last = first + n - 1;
  const events = visibleEvents(all.events, 'downloads-total', dayLabel(first), dayLabel(last));
  const box = boxOf(titled, events.length > 0);
  const ticks = niceTicks(peak);
  const top = ticks.at(-1) ?? 1;
  const yOf = (v: number): number => box.bottom - (finite(v) / top) * (box.bottom - box.top);
  const xs = Array.from({ length: n }, (_, j) => (n > 1 ? box.left + (j / (n - 1)) * (box.right - box.left) : (box.left + box.right) / 2));
  const motion = animates(all.charts, 'downloads-total');
  const c = ink(theme);
  const dayX = (day: number): number => xs[0]! + ((day - first) / Math.max(1, last - first)) * (xs[n - 1]! - xs[0]!);

  // the first snapshot's day, as a local index: the days before it are estimated
  const d0 = series.measuredFrom - from;
  // a day before the first snapshot's day is estimated; the first snapshot's day holds the snapshot's count, so it's measured
  const estimatedAt = (j: number): boolean => d0 > 0 && j < d0;
  const measuredDay = dayLabel(dayOf(series.start) + series.measuredFrom);
  const single = lines.length === 1;

  const [note, hint] =
    d0 <= 0
      ? ['Cumulative by group, measured from daily snapshots', MEASURED_HINT]
      : d0 >= n - 1
        ? ["Cumulative by group, estimated: each release's downloads spread over its live window", ESTIMATED_HINT]
        : [`Cumulative by group; dashed: estimated before the first snapshot on ${measuredDay}`, MIXED_HINT];

  const stroke = (color: string): string => `fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;
  const lineMarks = lines.flatMap((l) => {
    const ys = l.values.map(yOf);
    const dashed = d0 >= 1 && n >= 2 ? [`<path d="${linePath(xs, ys, 0, Math.min(d0, n - 1))}" ${stroke(l.color)} stroke-dasharray="5 4"/>`] : [];
    const solidFrom = Math.max(d0, 0);
    const solid = n - 1 > solidFrom ? [`<path d="${linePath(xs, ys, solidFrom, n - 1)}" ${stroke(l.color)}/>`] : [];
    return [...dashed, ...solid];
  });
  // a single group's line sits on a fade, as the stars chart's does
  const fade = single && n >= 2 ? [fadePath(xs, lines[0]!.values.map(yOf), box)] : [];

  const lastJ = n - 1;
  const ends = lines.map((l) => ({ line: l, y: yOf(l.values[lastJ] ?? 0) }));
  // the labels sit above their dots, pushed down where two would touch
  const labelY: number[] = [];
  let floor = -Infinity;
  for (const i of ends.map((_, k) => k).sort((a, b) => ends[a]!.y - ends[b]!.y)) {
    labelY[i] = Math.max(ends[i]!.y - 10, box.top + 10, floor);
    floor = labelY[i]! + LABEL_STEP;
  }
  // the whole stack moves up when its lowest label would reach the x labels
  const lift = Math.max(0, Math.max(...labelY) - (box.bottom - 4));
  const endMarks = ends.flatMap(({ line, y }, i) => {
    const value = line.values[lastJ] ?? 0;
    return [
      endDot(xs[lastJ]!, y, line.color, theme, `${dayLabel(last)}: ${line.label} ${exact(value)}`),
      halo({ x: xs[lastJ]! - 8, y: labelY[i]! - lift, value: compact(value), fill: c.primary, anchor: 'end', size: TYPE.md, weight: 600 }, c.surface),
    ];
  });

  // the latest crossings inside the window, each ringed in the overtaking group's colour
  const crossings = series.crossings.filter((x) => x.index >= from && x.index <= to).slice(-CROSSING_MAX);
  const label = (name: string): string => all.groups.find((g) => g.name === name)?.label ?? name;
  const rings = crossings.map((x) => {
    const j = x.index - from;
    const ahead = lines.find((l) => l.name === x.ahead)!;
    const tip = `${x.date}: ${label(x.ahead)} overtakes ${label(x.behind)}${x.estimated ? ' (estimated)' : ''}`;
    return `<circle cx="${px(xs[j]!)}" cy="${px(yOf(ahead.values[j] ?? 0))}" r="3.5" fill="none" stroke="${ahead.color}" stroke-width="2"><title>${esc(tip)}</title></circle>`;
  });

  // the first snapshot's day: a hairline, when the window shows days on both sides of it
  const marker = d0 > 0 && d0 < n - 1 ? measuredMarker(xs[d0]!, box, measuredDay, theme) : [];

  // about SAMPLES days spread over the window, plus the first snapshot, the crossings and the last day
  const steps = Math.min(SAMPLES, n) - 1;
  const picks = new Set<number>(Array.from({ length: steps + 1 }, (_, k) => (steps ? Math.round((k * (n - 1)) / steps) : 0)));
  if (d0 >= 0 && d0 < n) picks.add(d0);
  for (const x of crossings) picks.add(x.index - from);
  picks.add(lastJ);
  const sampled = [...picks].sort((a, b) => a - b);
  const hover = sampled.map((j, k) => {
    const left = k === 0 ? box.left : (xs[sampled[k - 1]!]! + xs[j]!) / 2;
    const right = k === sampled.length - 1 ? box.right : (xs[j]! + xs[sampled[k + 1]!]!) / 2;
    const parts = lines.map((l) => `${l.label} ${exact(l.values[j] ?? 0)}`).join(', ');
    const tip = `${dayLabel(first + j)}: ${parts}${estimatedAt(j) ? ' (estimated)' : ''}`;
    return `<rect x="${px(left)}" y="${box.top}" width="${px(right - left)}" height="${box.bottom - box.top}" fill-opacity="0"><title>${esc(tip)}</title></rect>`;
  });

  const marks = eventMarks(events, (date) => dayX(dayOf(date)), box, theme);
  const description = `${title}: ${lines.map((l) => `${l.label} ${exact(l.values[lastJ] ?? 0)}`).join(', ')} on ${dayLabel(last)}.`;
  return svgDocument(
    theme,
    title,
    description,
    [
      ...(single ? [`<defs>${areaGradient('total-fade', lines[0]!.color)}</defs>`] : []),
      ...heading(title, note, theme, keys, titled, hint),
      ...valueAxis(ticks, yOf, box, theme),
      ...xLabels(
        timeAxis(first, last, (day) => xs[0]! + ((day - first) / Math.max(1, last - first)) * (xs[n - 1]! - xs[0]!)),
        box.bottom + 20,
        theme,
      ),
      ...animated(motion, 'wipe', [...fade, ...lineMarks]),
      // before the end labels, so an event's line in the last days stays under the values
      ...animated(motion, 'fade', marks, `animation-delay:${LATE_MS}ms`),
      ...animated(motion, 'fade', [...marker, ...rings, ...endMarks], `animation-delay:${LATE_MS}ms`),
      ...hover,
    ],
    motion ? ['wipe', 'fade'] : [],
  );
}

/** The path through the points `a` to `b` of the line, inclusive, thinned to within STRAIGHT_PX of the curve. */
export function linePath(xs: number[], ys: number[], a: number, b: number): string {
  return keptPoints(xs, ys, a, b)
    .map((i, k) => `${k === 0 ? 'M' : 'L'}${px(xs[i]!)} ${px(ys[i]!)}`)
    .join('');
}

/** Douglas-Peucker: the indices from `a` to `b` that keep every point within STRAIGHT_PX of the path through them. */
function keptPoints(xs: number[], ys: number[], a: number, b: number): number[] {
  let worst = a;
  let deviation = 0;
  for (let i = a + 1; i < b; i++) {
    const expected = ys[a]! + ((ys[b]! - ys[a]!) * (xs[i]! - xs[a]!)) / (xs[b]! - xs[a]!);
    const off = Math.abs(ys[i]! - expected);
    if (off > deviation) {
      deviation = off;
      worst = i;
    }
  }
  if (deviation <= STRAIGHT_PX) return [a, b];
  return [...keptPoints(xs, ys, a, worst).slice(0, -1), ...keptPoints(xs, ys, worst, b)];
}

/** A label over the plot with a surface halo, so the lines and the hairline behind it don't cut through the text. */
function halo(o: { x: number; y: number; value: string; fill: string; anchor: 'start' | 'end'; size: number; weight: number }, surface: string): string {
  return `<text x="${px(o.x)}" y="${px(o.y)}" fill="${o.fill}" text-anchor="${o.anchor}" font-size="${o.size}" font-weight="${o.weight}" stroke="${surface}" stroke-width="3" paint-order="stroke">${esc(o.value)}</text>`;
}

/** The whole line of one group, closed down to the baseline, under its gradient. */
function fadePath(xs: number[], ys: number[], box: Box): string {
  const last = xs.length - 1;
  return `<path d="${linePath(xs, ys, 0, last)}L${px(xs[last]!)} ${px(box.bottom)}L${px(xs[0]!)} ${px(box.bottom)}Z" fill="url(#total-fade)"/>`;
}

/** A hairline down the plot at the first snapshot's day, with its label beside it at the foot, clear of the end values. */
function measuredMarker(x: number, box: Box, day: string, theme: Theme): string[] {
  const text = `Measured from ${timeLabel(0)(dayOf(day))}`;
  const inside = x + 6 + textWidth(text, TYPE.xs) <= box.right;
  return [
    `<line x1="${px(x)}" x2="${px(x)}" y1="${px(box.top)}" y2="${px(box.bottom)}" stroke="${ink(theme).muted}" stroke-width="1"><title>Measured from ${day}</title></line>`,
    halo({ x: inside ? x + 6 : x - 6, y: box.bottom - 6, value: text, fill: ink(theme).muted, anchor: inside ? 'start' : 'end', size: TYPE.xs, weight: 400 }, ink(theme).surface),
  ];
}
