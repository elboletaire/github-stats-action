// Reshaping of the Dataset that more than one section needs. Pure, so it is unit tested.

import { cloudflareUserSeries, type CloudflareData, type CloudflareUserSeries, type Dataset, type GroupInfo, type NpmData, type Period, type ReleaseRow } from '@github-stats-action/core';
import { DAY_MS, dayAxis } from './days';

/** The group of files the ignore list matched: kept in the data, never counted. */
export const IGNORED = 'ignored';

/** The groups that count downloads, in config order. */
export function countedGroups(d: Dataset): GroupInfo[] {
  return d.groups.filter((g) => g.name !== IGNORED);
}

/** A period's name: its epoch's label, or the span before the first epoch. */
export function periodName(p: Period, epochs: Dataset['epochs']): string {
  if (p.epoch >= 0) return epochs[p.epoch]?.label ?? p.version ?? '';
  return epochs.length ? `Before ${epochs[0]!.version}` : 'All releases';
}

/** A period's short axis label: its epoch version, or the release count when it has none. */
export function periodShort(p: Period, epochs: Dataset['epochs']): string {
  if (p.epoch >= 0) return p.version ?? '';
  return epochs.length ? `<${epochs[0]!.version}` : 'all';
}

/** Totals per platform label of one group, summed over every release, largest first. */
export function platformTotals(d: Dataset, group: string): Array<[label: string, downloads: number]> {
  const sums = new Map<string, number>();
  for (const release of d.releases) {
    for (const file of release.files) {
      if (file.group !== group) continue;
      sums.set(file.label, (sums.get(file.label) ?? 0) + file.downloads);
    }
  }
  return [...sums.entries()].sort((a, b) => b[1] - a[1]);
}

/** One column of the all-versions table: a platform label within one group. */
export interface PivotColumn {
  key: string;
  group: GroupInfo;
  label: string;
  downloads: number;
}

/** Columns of the all-versions table: each counted group's labels, largest first, groups in config order. */
export function pivotColumns(d: Dataset): PivotColumn[] {
  const out: PivotColumn[] = [];
  for (const group of countedGroups(d)) {
    const columns = platformTotals(d, group.name).map(([label, downloads]) => ({
      key: `${group.name}\u0001${label}`,
      group,
      label,
      downloads,
    }));
    out.push(...columns);
  }
  return out;
}

/** Downloads of each pivot column in one release, keyed like `PivotColumn.key`. */
export function releaseCells(release: ReleaseRow): Map<string, number> {
  const cells = new Map<string, number>();
  for (const file of release.files) cells.set(`${file.group}\u0001${file.label}`, file.downloads);
  return cells;
}

/** The last day index of each month on a day axis from `start` over `length` days; the latest day closes the last month. */
export function monthEnds(start: string, length: number): number[] {
  const axis = dayAxis(start);
  const out: number[] = [];
  for (let i = 0; i < length; i++) {
    if (i === length - 1 || axis.month(i + 1) !== axis.month(i)) out.push(i);
  }
  return out;
}

/** Whether a day of the cumulative total is estimated: the days before the first snapshot's day. That day holds the snapshot's count, so it is measured. */
export const isEstimatedDay = (measuredFrom: number, i: number): boolean => measuredFrom > 0 && i < measuredFrom;

/** Whether the total has no measured change, so its only measured day is the first snapshot's: the lines are estimated up to it. */
export const onlyEstimated = (measuredFrom: number, n: number): boolean => measuredFrom > 0 && measuredFrom >= n - 1;

/** The npm packages on one day axis: one value per UTC day from the first stored day to the latest, per package. */
export function npmDaily(npm: NpmData): { start: string; series: number[][] } {
  const first = Date.parse(`${npm.first}T00:00:00Z`);
  const n = Math.round((Date.parse(`${npm.latest}T00:00:00Z`) - first) / DAY_MS) + 1;
  const series = npm.packages.map((pkg) => {
    const values = new Array<number>(n).fill(0);
    for (const day of pkg.days) values[Math.round((Date.parse(`${day.date}T00:00:00Z`) - first) / DAY_MS)] = day.downloads;
    return values;
  });
  return { start: npm.first, series };
}

/** The lines (the usage chart's by default) with their users per UTC day, from the first stored day to the latest; zero where no day is stored, as no rows means no checks. */
export function cloudflareDaily(cf: CloudflareData, series: CloudflareUserSeries[] = cloudflareUserSeries(cf)): { start: string; lines: { label: string; values: number[] }[] } {
  const first = Date.parse(`${cf.first}T00:00:00Z`);
  const n = Math.round((Date.parse(`${cf.latest}T00:00:00Z`) - first) / DAY_MS) + 1;
  const lines = series.map((line) => {
    const values = new Array<number>(n).fill(0);
    for (const point of line.values) values[Math.round((Date.parse(`${point.date}T00:00:00Z`) - first) / DAY_MS)] = point.users;
    return { label: line.label, values };
  });
  return { start: cf.first, lines };
}
