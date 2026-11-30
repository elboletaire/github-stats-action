// Downloads per day: measured bars by group when there are enough measured days, otherwise the
// estimated per-day series by group as stacked areas. The note says which one it is.

import type { Dataset } from '@github-stats-action/core';
import { MARK, animates, visibleEvents } from '@github-stats-action/core';
import {
  areaGradient,
  barWidth,
  dayLabel,
  dayOf,
  edgeAnchor,
  emptyNote,
  finite,
  heading,
  timeLabel,
  niceTicks,
  PAD,
  PLOT_LEFT,
  plotTop,
  plural,
  px,
  sample,
  seriesColor,
  showTitle,
  stack,
  svgDocument,
  valueAxis,
  WIDTH,
  xLabels,
  type Box,
  type Key,
  type Segment,
  type Theme,
} from './svg';
import { eventMarks } from './events';
import { LATE_MS, animated, animatedRun } from './motion';
import { windowed, windowSet } from './window';

/** Measured bars need at least this many snapshot days; before that the estimate is shown. */
export const MIN_MEASURED_DAYS = 14;

/** The hint kept when titles are hidden: short, so it clears the legend. */
const ESTIMATED_HINT = 'Estimated per day';
const MEASURED_HINT = 'Measured per day';

const boxOf = (titled: boolean, labelled = false): Box => ({ left: PLOT_LEFT, right: WIDTH - PAD, top: plotTop(titled, labelled), bottom: 252 });
const title = 'Downloads per day';

export function downloadsPerDayChart(all: Dataset, theme: Theme): string {
  // bars or areas are chosen on the whole history; the window only narrows the days drawn
  const measuredAll = all.measuredDaily.length;
  const dataset = windowed(all, 'downloads-per-day');
  const keys: Key[] = dataset.groups.map((g) => ({ label: g.label, color: seriesColor(theme, g.color) }));
  const titled = showTitle(dataset, 'downloads-per-day');
  const empty = windowSet(all, 'downloads-per-day') ? 'No downloads in this window' : 'No downloads yet';
  if (measuredAll >= MIN_MEASURED_DAYS) {
    if (dataset.measuredDaily.length === 0) {
      const note = 'Measured, change between daily snapshots (0 days)';
      return emptyChart(theme, keys, note, MEASURED_HINT, boxOf(titled), titled, empty);
    }
    return measuredBars(dataset, theme, keys, titled);
  }
  const note = `Estimated, spread over each release's live window (measured needs ${MIN_MEASURED_DAYS} days, have ${plural(measuredAll, 'day')})`;
  return estimatedAreas(dataset, theme, keys, note, titled, empty);
}

/** A chart with nothing to draw: its note, and the message in the middle of the plot. */
function emptyChart(theme: Theme, keys: Key[], note: string, hint: string, box: Box, titled: boolean, message: string): string {
  return svgDocument(theme, title, `${title}: ${message.toLowerCase()}.`, [...heading(title, note, theme, keys, titled, hint), emptyNote(message, box, theme)]);
}

function measuredBars(dataset: Dataset, theme: Theme, keys: Key[], titled: boolean): string {
  const days = dataset.measuredDaily;
  const motion = animates(dataset.charts, 'downloads-per-day');
  // a measured day covers the days that end on its date, so the first one reaches back before itself
  const events = visibleEvents(dataset.events, 'downloads-per-day', dayLabel(dayOf(days[0]!.date) - days[0]!.days + 1), days.at(-1)!.date);
  const box = boxOf(titled, events.length > 0);
  const totals = days.map((d) => dataset.groups.reduce((sum, g) => sum + finite(d.groups[g.name] ?? 0), 0));
  const ticks = niceTicks(Math.max(0, ...totals));
  const top = ticks.at(-1) ?? 1;
  const yOf = (v: number): number => box.bottom - (finite(v) / top) * (box.bottom - box.top);

  const slot = (box.right - box.left) / days.length;
  const width = barWidth(slot);
  // an event sits on the bar of the measured day whose span holds it; a day inside no span has no mark
  const marks = eventMarks(
    events,
    (date) => {
      const day = dayOf(date);
      const i = days.findIndex((d) => day > dayOf(d.date) - d.days && day <= dayOf(d.date));
      return i < 0 ? undefined : box.left + i * slot + slot / 2;
    },
    box,
    theme,
  );
  const columns = days.map((d, i) => {
    const x = box.left + i * slot + (slot - width) / 2;
    const span = d.days > 1 ? ` (${d.days} days)` : '';
    const segments: Segment[] = dataset.groups.map((g) => {
      const value = finite(d.groups[g.name] ?? 0);
      return { value, color: seriesColor(theme, g.color), title: `${d.date}, ${g.label}: ${value}${span}` };
    });
    return stack(x, width, yOf, segments);
  });

  // the labels follow the window's length, like the estimate's: days, months or years
  const label = timeLabel(dayOf(days.at(-1)!.date) - dayOf(days[0]!.date));
  const picks = sample(days.length);
  const labels = picks.map((i, k) => ({
    x: box.left + i * slot + slot / 2,
    value: label(dayOf(days[i]!.date)),
    anchor: edgeAnchor(k, picks.length),
  }));

  const note = `Measured, change between daily snapshots (${plural(days.length, 'day')})`;
  return svgDocument(theme, title, `${title}: measured from daily snapshots.`, [
    ...heading(title, note, theme, keys, titled, MEASURED_HINT),
    ...valueAxis(ticks, yOf, box, theme),
    ...xLabels(labels, box.bottom + 20, theme),
    ...animatedRun(motion, 'rise', columns),
    ...animated(motion, 'fade', marks, `animation-delay:${LATE_MS}ms`),
  ], motion ? ['rise', ...(marks.length ? ['fade' as const] : [])] : []);
}

function estimatedAreas(dataset: Dataset, theme: Theme, keys: Key[], note: string, titled: boolean, empty: string): string {
  const { estimatedDaily } = dataset;
  const motion = animates(dataset.charts, 'downloads-per-day');
  const count = Math.max(0, ...dataset.groups.map((g) => estimatedDaily.groups[g.name]?.length ?? 0));
  const start = dayOf(estimatedDaily.start);
  const events = visibleEvents(dataset.events, 'downloads-per-day', dayLabel(start), dayLabel(start + count - 1));
  const box = boxOf(titled, events.length > 0);
  const valueOf = (name: string, i: number): number => finite(estimatedDaily.groups[name]?.[i] ?? 0);

  const sums = Array.from({ length: count }, (_, i) => dataset.groups.reduce((sum, g) => sum + valueOf(g.name, i), 0));
  const ticks = niceTicks(Math.max(0, ...sums));
  const top = ticks.at(-1) ?? 1;
  const yOf = (v: number): number => box.bottom - (finite(v) / top) * (box.bottom - box.top);
  const xOf = (i: number): number => (count > 1 ? box.left + (i / (count - 1)) * (box.right - box.left) : (box.left + box.right) / 2);

  // Each group is a band stacked on the ones before it, its line along the top. A lone band fades to the
  // baseline; stacked bands each take a flat wash, since fades on top of each other blur into one.
  const stacked = dataset.groups.filter((g) => (estimatedDaily.groups[g.name] ?? []).some((v) => v > 0)).length > 1;
  let lower = new Array<number>(count).fill(0);
  const defs: string[] = [];
  const areas: string[] = [];
  dataset.groups.forEach((g, k) => {
    const base = lower;
    const upper = base.map((v, i) => v + valueOf(g.name, i));
    lower = upper;
    if (!upper.some((v, i) => v > (base[i] ?? 0))) return;
    const color = seriesColor(theme, g.color);
    const id = `day-fade-${k}`;
    if (!stacked) defs.push(areaGradient(id, color));
    const fill = stacked ? `${color}" fill-opacity="${MARK.areaStack}` : `url(#${id})`;
    areas.push(areaShape(xOf, yOf, upper, base, color, fill));
  });

  const marks = sample(count);
  const label = timeLabel(count);
  const labels = marks.map((i, k) => ({ x: xOf(i), value: label(start + i), anchor: edgeAnchor(k, marks.length) }));
  const eventLines = eventMarks(events, (date) => xOf(dayOf(date) - start), box, theme);

  const body =
    count === 0
      ? [emptyNote(empty, box, theme)]
      : [
          ...(defs.length ? [`<defs>${defs.join('')}</defs>`] : []),
          ...valueAxis(ticks, yOf, box, theme),
          ...xLabels(labels, box.bottom + 20, theme),
          ...animated(motion, 'wipe', areas),
          ...animated(motion, 'fade', eventLines, `animation-delay:${LATE_MS}ms`),
        ];

  return svgDocument(
    theme,
    title,
    `${title}: estimated per day by group.`,
    [...heading(title, note, theme, keys, titled, ESTIMATED_HINT), ...body],
    motion && areas.length ? ['wipe', ...(eventLines.length ? ['fade' as const] : [])] : [],
  );
}

// The band between `base` and `upper`, filled with `fill` (a colour or a gradient reference), with a 2px line
// along `upper`. A point on a straight run (equal to both neighbours on both edges) is dropped; the shape is unchanged.
function areaShape(xOf: (i: number) => number, yOf: (v: number) => number, upper: number[], base: number[], color: string, fill: string): string {
  const bends = (a: number[], i: number): boolean => a[i] !== a[i - 1] || a[i] !== a[i + 1];
  const kept = upper.map((_, i) => i).filter((i) => bends(upper, i) || bends(base, i));
  const top = kept.map((i, k) => `${k === 0 ? 'M' : 'L'}${px(xOf(i))} ${px(yOf(upper[i] ?? 0))}`).join('');
  const bottom = kept.map((i) => `L${px(xOf(i))} ${px(yOf(base[i] ?? 0))}`).reverse().join('');
  return [
    `<path d="${top}${bottom}Z" fill="${fill}"/>`,
    `<path d="${top}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`,
  ].join('');
}
