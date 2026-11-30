// npm downloads per week: the daily counts summed into 7-day weeks that end on the latest stored day,
// stacked by package. One path per package keeps the file small enough for a README.

import type { Dataset, NpmData } from '@github-stats-action/core';
import { animates, visibleEvents } from '@github-stats-action/core';
import {
  barWidth,
  dayOf,
  edgeAnchor,
  emptyNote,
  finite,
  heading,
  niceTicks,
  PAD,
  PLOT_LEFT,
  plotTop,
  plural,
  sample,
  seriesColor,
  showTitle,
  stackBars,
  svgDocument,
  svgText,
  textWidth,
  timeLabel,
  valueAxis,
  WIDTH,
  xLabels,
  type Box,
  type Key,
  type Theme,
} from './svg';
import { eventMarks } from './events';
import { LATE_MS, animated, buckets, staggerDelay } from './motion';
import { windowed } from './window';
import { INK, TYPE } from '@github-stats-action/core/theme';

const WEEK = 7;
const title = 'npm downloads per week';
const LEGEND_ROW = 16;

/** The legend split into rows that fit `width`: long package names can't share one line. */
export function legendRows(keys: Key[], width: number): Key[][] {
  const rows: Key[][] = [];
  let used = 0;
  for (const key of keys) {
    const w = 14 + textWidth(key.label, TYPE.sm);
    if (rows.length === 0 || used + 18 + w > width) {
      rows.push([key]);
      used = w;
    } else {
      rows[rows.length - 1]!.push(key);
      used += 18 + w;
    }
  }
  return rows;
}

/** Each package's daily counts summed per week. The last week ends on the latest stored day; the first may be short. */
export function weeklySums(npm: NpmData): { ends: number[]; sums: number[][] } {
  const latest = dayOf(npm.latest);
  const count = Math.floor((latest - dayOf(npm.first)) / WEEK) + 1;
  const sums = npm.packages.map(() => new Array<number>(count).fill(0));
  npm.packages.forEach((pkg, p) => {
    for (const day of pkg.days) {
      const weeksAgo = Math.floor((latest - dayOf(day.date)) / WEEK);
      sums[p]![count - 1 - weeksAgo]! += day.downloads;
    }
  });
  const ends = Array.from({ length: count }, (_, w) => latest - (count - 1 - w) * WEEK);
  return { ends, sums };
}

export function npmDownloadsChart(all: Dataset, theme: Theme): string {
  const dataset = windowed(all, 'npm-downloads');
  const npm = dataset.npm;
  if (!npm) throw new Error('npmDownloadsChart needs dataset.npm');
  const titled = showTitle(dataset, 'npm-downloads');
  const motion = animates(dataset.charts, 'npm-downloads');
  const keys: Key[] = npm.packages.map((pkg) => ({ label: pkg.label, color: seriesColor(theme, pkg.color) }));
  // the legend wraps under the note; the plot starts below its last row
  const rows = keys.length > 1 ? legendRows(keys, WIDTH - 2 * PAD) : [];
  const legendY0 = titled ? 68 : 40;
  const { ends, sums } = weeklySums(npm);
  const count = ends.length;
  if (count === 0) {
    const box: Box = { left: PLOT_LEFT, right: WIDTH - PAD, top: plotTop(titled), bottom: 252 };
    const message = 'No npm downloads in this window';
    return svgDocument(theme, title, `${title}: ${message.toLowerCase()}.`, [
      ...heading(title, `Weekly sums of npm's daily counts`, theme, [], titled),
      emptyNote(message, box, theme),
    ]);
  }

  const totals = ends.map((_, w) => sums.reduce((sum, row) => sum + finite(row[w] ?? 0), 0));
  const ticks = niceTicks(Math.max(0, ...totals));
  const scaleTop = ticks.at(-1) ?? 1;
  const events = visibleEvents(dataset.events, 'npm-downloads', npm.first, npm.latest);
  // the event labels sit above the legend, so they clear it by their own rows
  const legendBottom = rows.length ? legendY0 + LEGEND_ROW * rows.length + 8 : 0;
  const box: Box = { left: PLOT_LEFT, right: WIDTH - PAD, top: Math.max(plotTop(titled, events.length > 0), legendBottom + (events.length ? 32 : 0)), bottom: 252 };
  const yOf = (v: number): number => box.bottom - (finite(v) / scaleTop) * (box.bottom - box.top);
  const legend = rows.flatMap((row, r) => {
    let x = PAD;
    const y = legendY0 + r * LEGEND_ROW;
    return row.flatMap((key) => {
      const at = x;
      x += 14 + textWidth(key.label, TYPE.sm) + 18;
      return [
        `<circle cx="${at + 4}" cy="${y - 4}" r="4" fill="${key.color}"/>`,
        svgText({ x: at + 14, y, value: key.label, fill: INK[theme].secondary, size: TYPE.sm }),
      ];
    });
  });

  const slot = (box.right - box.left) / count;
  const width = barWidth(slot);
  // the segments of each week, bottom to top: when still, one path per package over all weeks; when moving, one group per bucket of weeks, with one path per package
  const weeks: { index: number; d: string }[][] = Array.from({ length: count }, () => []);
  for (let w = 0; w < count; w++) {
    const x = box.left + w * slot + (slot - width) / 2;
    weeks[w] = stackBars(x, width, yOf, sums.map((row) => row[w] ?? 0));
  }
  const pathOf = (p: number, segments: { index: number; d: string }[]): string => {
    const d = segments.filter((s) => s.index === p).map((s) => s.d).join('');
    return d ? `<path d="${d}" fill="${seriesColor(theme, npm.packages[p]!.color)}"/>` : '';
  };
  const bars = motion
    ? buckets(count).flatMap((bucket) =>
        animated(
          true,
          'rise',
          npm.packages.map((_, p) => pathOf(p, bucket.flatMap((w) => weeks[w]!))).filter(Boolean),
          staggerDelay(bucket[0]!, count),
        ),
      )
    : npm.packages.map((_, p) => pathOf(p, weeks.flat())).filter(Boolean);

  // weeks count back from the latest day, so the short first week is the last one in the array
  const marks = eventMarks(
    events,
    (date) => {
      const w = count - 1 - Math.floor((dayOf(npm.latest) - dayOf(date)) / WEEK);
      return w >= 0 ? box.left + w * slot + slot / 2 : undefined;
    },
    box,
    theme,
  );
  const label = timeLabel(count * WEEK);
  const picks = sample(count);
  const labels = picks.map((w, k) => ({
    x: box.left + w * slot + slot / 2,
    value: label(ends[w]!),
    anchor: edgeAnchor(k, picks.length),
  }));

  const note = `Weekly sums of npm's daily counts, ${plural(count, 'week')} to ${npm.latest}`;
  return svgDocument(theme, title, `${title}: daily npm counts summed per week, stacked by package.`, [
    ...heading(title, note, theme, [], titled, 'Weekly, from npm daily counts'),
    ...legend,
    ...valueAxis(ticks, yOf, box, theme),
    ...xLabels(labels, box.bottom + 20, theme),
    ...bars,
    ...animated(motion, 'fade', marks, `animation-delay:${LATE_MS}ms`),
  ], motion ? ['rise', ...(marks.length ? ['fade' as const] : [])] : []);
}
