// Cumulative release downloads per UTC day, one series per group: estimated before the first snapshot,
// measured from it on. The crossings are the days one group overtakes another.

import { DAY_MS, utcDate } from './estimate';
import type { Dataset } from './types';

export interface Crossing {
  /** Index into the series' days. */
  index: number;
  date: string;
  /** The group that went from behind to ahead. */
  ahead: string;
  behind: string;
  /** The day is before the first snapshot, or is the first snapshot's day, which the estimate's step can reach. */
  estimated: boolean;
}

export interface CumulativeDownloads {
  /** UTC day of index 0. */
  start: string;
  /** Index of the first snapshot's day; 0 when every day is measured. */
  measuredFrom: number;
  /** One value per UTC day from `start` to the latest day, per group. */
  groups: Record<string, number[]>;
  crossings: Crossing[];
}

/** Differences smaller than this are ties, so groups touching at zero don't count as crossing. */
const TIE = 0.5;

/** The cumulative series of every group, meeting the snapshots' totals. Empty without release downloads. */
export function cumulativeDownloads(d: Dataset): CumulativeDownloads {
  const snapshotDay = Date.parse(utcDate(Date.parse(d.snapshotAt)));
  if (!d.releaseDownloads) return { start: utcDate(snapshotDay), measuredFrom: 0, groups: {}, crossings: [] };

  const names = d.groups.map((g) => g.name);
  const { estimatedDaily, measuredDaily } = d;
  const first = measuredDaily[0];
  // the first snapshot's day: the first measured change's date, less the days it covers
  const firstDay = first ? Date.parse(first.date) - first.days * DAY_MS : snapshotDay;
  const lastDay = Math.max(snapshotDay, measuredDaily.length ? Date.parse(measuredDaily.at(-1)!.date) : snapshotDay);
  const estimateStart = Date.parse(estimatedDaily.start);
  const start = Math.min(estimateStart, firstDay);
  const length = (lastDay - start) / DAY_MS + 1;
  const measuredFrom = (firstDay - start) / DAY_MS;
  const offset = (estimateStart - start) / DAY_MS;

  const groups: Record<string, number[]> = {};
  for (const name of names) {
    const values = new Array<number>(length).fill(0);

    // the estimate's running sum, from the estimate's first day
    const estimate = estimatedDaily.groups[name] ?? [];
    const sums = new Array<number>(length).fill(0);
    let sum = 0;
    for (let i = 0; i < length; i++) {
      sum += estimate[i - offset] ?? 0;
      sums[i] = sum;
    }

    // the first snapshot's count, from the totals less every measured change
    const measuredTotal = measuredDaily.reduce((acc, day) => acc + (day.groups[name] ?? 0), 0);
    const firstCount = (d.totals.groups[name] ?? 0) - measuredTotal;
    // scaled so the estimate meets the first snapshot's count on its day; no estimate means a step there
    const scale = sums[measuredFrom]! > 0 ? Math.max(0, firstCount) / sums[measuredFrom]! : 0;
    for (let i = 0; i < measuredFrom; i++) values[i] = scale * sums[i]!;

    // the measured changes as knots, with the days between them in a straight line
    const knots: [number, number][] = [[measuredFrom, firstCount]];
    let running = firstCount;
    for (const day of measuredDaily) {
      running += day.groups[name] ?? 0;
      knots.push([(Date.parse(day.date) - start) / DAY_MS, running]);
    }
    let k = 0;
    for (let i = measuredFrom; i < length; i++) {
      while (k + 1 < knots.length && knots[k + 1]![0] <= i) k++;
      const [x0, y0] = knots[k]!;
      const next = knots[k + 1];
      values[i] = next ? y0 + ((next[1] - y0) * (i - x0)) / (next[0] - x0) : y0;
    }

    groups[name] = values.map((v) => (Number.isFinite(v) ? Math.max(0, v) : 0));
  }

  const crossings: Crossing[] = [];
  for (let a = 0; a < names.length; a++) {
    for (let b = a + 1; b < names.length; b++) {
      const x = groups[names[a]!]!;
      const y = groups[names[b]!]!;
      let sign = 0;
      for (let i = 0; i < length; i++) {
        const diff = x[i]! - y[i]!;
        if (Math.abs(diff) < TIE) continue;
        const next = Math.sign(diff);
        if (sign !== 0 && next !== sign) {
          const [ahead, behind] = next > 0 ? [names[a]!, names[b]!] : [names[b]!, names[a]!];
          crossings.push({ index: i, date: utcDate(start + i * DAY_MS), ahead, behind, estimated: measuredFrom > 0 && i <= measuredFrom });
        }
        sign = next;
      }
    }
  }
  crossings.sort((p, q) => p.index - q.index);

  return { start: utcDate(start), measuredFrom, groups, crossings };
}
