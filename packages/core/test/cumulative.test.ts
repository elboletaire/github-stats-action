import { describe, expect, it } from 'vitest';
import { cumulativeDownloads } from '../src/cumulative';
import type { Dataset, MeasuredDay } from '../src/types';
import { buildFixtureDataset } from '../../../scripts/fixture-dataset';

const DAY = 86_400_000;
const dateOf = (i: number, from = '2026-01-01'): string => new Date(Date.parse(from) + i * DAY).toISOString().slice(0, 10);

const measured = (date: string, days: number, app: number, cli: number): MeasuredDay => ({
  date,
  days,
  groups: { app, cli },
  stars: 0,
  docker: null,
  counters: {},
});

/** A small dataset of two groups, app and cli, with no stars and no Docker. */
function dataset(over: Partial<Dataset>): Dataset {
  return {
    repo: 'acme/tool',
    generatedAt: '2026-01-10T10:00:00Z',
    snapshotAt: '2026-01-10T09:00:00Z',
    groups: [
      { name: 'app', label: 'App', color: 0 },
      { name: 'cli', label: 'CLI', color: 1 },
    ],
    epochs: [],
    counters: [],
    totals: { groups: { app: 0, cli: 0 }, downloads: 0, stars: 0, forks: 0, docker: null, counters: {} },
    releases: [],
    periods: [],
    estimatedDaily: { start: '2026-01-01', groups: { app: [], cli: [] } },
    measuredDaily: [],
    stars: [],
    releaseDownloads: true,
    ...over,
  };
}

describe('cumulativeDownloads on the fixture', () => {
  it('ends every group at its total, with the first snapshot as the measured start', async () => {
    const fixture = await buildFixtureDataset();
    const c = cumulativeDownloads(fixture);
    expect(c.groups.app!.at(-1)).toBe(373);
    expect(c.groups.cli!.at(-1)).toBe(11828);
    expect(dateOf(c.measuredFrom, c.start)).toBe('2026-10-17');
    expect(c.groups.app![c.measuredFrom]).toBe(300);
    expect(c.groups.cli![c.measuredFrom]).toBe(11773);
  });

  it('never decreases and has no crossings', async () => {
    const c = cumulativeDownloads(await buildFixtureDataset());
    for (const values of Object.values(c.groups)) {
      values.forEach((v, i) => {
        if (i > 0) expect(v).toBeGreaterThanOrEqual(values[i - 1]!);
      });
    }
    expect(c.crossings).toEqual([]);
  });
});

describe('cumulativeDownloads', () => {
  it('gives nothing without release downloads', () => {
    const c = cumulativeDownloads(dataset({ releaseDownloads: false }));
    expect(c.groups).toEqual({});
    expect(c.crossings).toEqual([]);
  });

  it('estimates every day and ends at the totals when there are no measured days', () => {
    const c = cumulativeDownloads(
      dataset({
        totals: { groups: { app: 50, cli: 0 }, downloads: 50, stars: 0, forks: 0, docker: null, counters: {} },
        estimatedDaily: { start: '2026-01-01', groups: { app: Array(10).fill(1), cli: Array(10).fill(0) } },
      }),
    );
    expect(c.start).toBe('2026-01-01');
    expect(c.measuredFrom).toBe(9);
    // the estimate's running sum 1..10, scaled by 50 / 10 to meet the snapshot's 50 on its day
    expect(c.groups.app).toEqual(Array.from({ length: 10 }, (_, i) => 5 * (i + 1)));
    expect(c.groups.cli!.every((v) => v === 0)).toBe(true);
  });

  it('starts from the first snapshot when it is the first day, so every day is measured', () => {
    const c = cumulativeDownloads(
      dataset({
        snapshotAt: '2026-01-03T09:00:00Z',
        totals: { groups: { app: 10, cli: 1 }, downloads: 11, stars: 0, forks: 0, docker: null, counters: {} },
        measuredDaily: [measured('2026-01-02', 1, 4, 1), measured('2026-01-03', 1, 6, 0)],
      }),
    );
    expect(c.measuredFrom).toBe(0);
    expect(c.groups.app).toEqual([0, 4, 10]);
    expect(c.groups.cli).toEqual([0, 1, 1]);
  });

  it('interpolates a straight line across the days of a gap', () => {
    // the first snapshot is 2026-01-01 with 3 downloads; the next, 3 days later, has 12
    const c = cumulativeDownloads(
      dataset({
        snapshotAt: '2026-01-04T09:00:00Z',
        totals: { groups: { app: 12, cli: 0 }, downloads: 12, stars: 0, forks: 0, docker: null, counters: {} },
        measuredDaily: [measured('2026-01-04', 3, 9, 0)],
      }),
    );
    expect(c.measuredFrom).toBe(0);
    expect(c.groups.app).toEqual([3, 6, 9, 12]);
  });

  it('steps to the first snapshot when the estimate has nothing before it', () => {
    const c = cumulativeDownloads(
      dataset({
        snapshotAt: '2026-01-04T09:00:00Z',
        totals: { groups: { app: 5, cli: 5 }, downloads: 10, stars: 0, forks: 0, docker: null, counters: {} },
        estimatedDaily: { start: '2026-01-01', groups: { app: [0, 0, 0, 0], cli: [1, 1, 1, 1] } },
        measuredDaily: [measured('2026-01-04', 1, 2, 0)],
      }),
    );
    // the first snapshot holds 3 of the 5 (2 came after it), and the estimate is zero before it
    expect(c.measuredFrom).toBe(2);
    expect(c.groups.app).toEqual([0, 0, 3, 5]);
  });

  it('keeps every value finite and not negative when a delta is larger than the total', () => {
    const c = cumulativeDownloads(
      dataset({
        snapshotAt: '2026-01-05T09:00:00Z',
        totals: { groups: { app: 50, cli: 0 }, downloads: 50, stars: 0, forks: 0, docker: null, counters: {} },
        estimatedDaily: { start: '2026-01-01', groups: { app: [1, 1, 1, 1, 1], cli: [] } },
        measuredDaily: [measured('2026-01-05', 1, 100, 0)],
      }),
    );
    expect(c.groups.app).toEqual([0, 0, 0, 0, 50]);
    for (const v of c.groups.app!) expect(Number.isFinite(v) && v >= 0).toBe(true);
  });

  it('gives one crossing when app passes cli after the first snapshot', () => {
    const c = cumulativeDownloads(
      dataset({
        snapshotAt: '2026-01-04T09:00:00Z',
        totals: { groups: { app: 14, cli: 13 }, downloads: 27, stars: 0, forks: 0, docker: null, counters: {} },
        measuredDaily: [measured('2026-01-02', 1, 6, 2), measured('2026-01-03', 1, 8, 0), measured('2026-01-04', 1, 0, 1)],
      }),
    );
    expect(c.groups.cli).toEqual([10, 12, 12, 13]);
    expect(c.crossings).toEqual([{ index: 2, date: '2026-01-03', ahead: 'app', behind: 'cli', estimated: false }]);
  });

  it('flags a crossing in the estimate as estimated', () => {
    const c = cumulativeDownloads(
      dataset({
        snapshotAt: '2026-01-05T09:00:00Z',
        totals: { groups: { app: 15, cli: 4 }, downloads: 19, stars: 0, forks: 0, docker: null, counters: {} },
        estimatedDaily: { start: '2026-01-01', groups: { app: [0, 0, 5, 0], cli: [2, 2, 0, 0] } },
        measuredDaily: [measured('2026-01-05', 1, 10, 0)],
      }),
    );
    expect(c.measuredFrom).toBe(3);
    expect(c.groups.cli).toEqual([2, 4, 4, 4, 4]);
    expect(c.crossings).toEqual([{ index: 2, date: '2026-01-03', ahead: 'app', behind: 'cli', estimated: true }]);
  });

  it('flags a crossing on the first snapshot day as estimated', () => {
    // the estimate's last day is the first snapshot's day: app passes cli there, where the series steps to the snapshot
    const c = cumulativeDownloads(
      dataset({
        snapshotAt: '2026-01-05T09:00:00Z',
        totals: { groups: { app: 15, cli: 4 }, downloads: 19, stars: 0, forks: 0, docker: null, counters: {} },
        estimatedDaily: { start: '2026-01-01', groups: { app: [0, 0, 0, 5], cli: [2, 2, 2, 0] } },
        measuredDaily: [measured('2026-01-05', 1, 10, 0)],
      }),
    );
    expect(c.measuredFrom).toBe(3);
    expect(c.crossings).toEqual([{ index: 3, date: '2026-01-04', ahead: 'app', behind: 'cli', estimated: true }]);
  });

  it('gives no crossing when two groups touch and then separate on the same side', () => {
    const c = cumulativeDownloads(
      dataset({
        snapshotAt: '2026-01-03T09:00:00Z',
        totals: { groups: { app: 8, cli: 6 }, downloads: 14, stars: 0, forks: 0, docker: null, counters: {} },
        measuredDaily: [measured('2026-01-02', 1, 3, 3), measured('2026-01-03', 1, 5, 3)],
      }),
    );
    expect(c.groups.app).toEqual([0, 3, 8]);
    expect(c.groups.cli).toEqual([0, 3, 6]);
    expect(c.crossings).toEqual([]);
  });
});
