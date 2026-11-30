import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { addDays, buildCloudflareData, buildNpmData, type CloudflareRule, type CloudflareSeries, type Dataset, type EventRule, type NpmDay } from '@github-stats-action/core';
import { renderCharts } from '../src/index';
import { eventMarks } from '../src/events';
import { textWidth } from '../src/svg';

const fixture = async (): Promise<Dataset> =>
  JSON.parse(await readFile(resolve(import.meta.dirname, '../../../fixtures/dataset.json'), 'utf8')) as Dataset;

const TAG = /<(\/?)([A-Za-z][\w:-]*)([^>]*?)(\/?)>/g;

/** Tags nest and close, and nothing in the text is left unescaped. A small stand-in for an XML parser. */
function expectWellFormed(svg: string): void {
  const open: string[] = [];
  for (const match of svg.matchAll(TAG)) {
    const [, closing, name = '', , selfClosing] = match;
    if (closing) expect(open.pop()).toBe(name);
    else if (!selfClosing) open.push(name);
  }
  expect(open).toEqual([]);
  expect(svg.replace(TAG, '').match(/&(?!(amp|lt|gt|quot|apos|#\d+);)/)).toBeNull();
}

/** The dashed event lines in a chart: one per event it draws. */
const eventLines = (svg: string): number => svg.match(/stroke-dasharray="3 3"><title>/g)?.length ?? 0;

const file = (files: { path: string; content: string }[], path: string): string => {
  const found = files.find((f) => f.path === path);
  if (!found) throw new Error(`no ${path}`);
  return found.content;
};

/** A label's baseline, from its text. */
const labelY = (svg: string, label: string): number | undefined => {
  const match = svg.match(new RegExp(`<text x="[\\d.]+" y="([\\d.]+)"[^>]*>${label}</text>`));
  return match ? Number(match[1]) : undefined;
};

const RULE: CloudflareRule = {
  accountId: '0'.repeat(32),
  dataset: 'manga_downloader_checks',
  label: 'Update checks',
  users: 'index1',
  dimensions: [{ name: 'client', label: 'App vs CLI', column: 'blob1' }],
};

/** Seven packages' worth of npm data over `days`, ending on 2026-10-17. */
function npm(days = 300) {
  const latest = Date.parse('2026-10-17T00:00:00Z');
  const series = (i: number): NpmDay[] =>
    Array.from({ length: days }, (_, k) => ({
      date: new Date(latest - (days - 1 - k) * 864e5).toISOString().slice(0, 10),
      downloads: ((k * (i + 3)) % 97) + i,
    }));
  return buildNpmData(
    Array.from({ length: 3 }, (_, i) => ({
      label: `pkg-${i}`,
      series: { schema: 1 as const, package: `pkg-${i}`, days: series(i) },
    })),
  )!;
}

/** Fourteen Cloudflare days ending on 2026-10-18. */
function cloudflare(): NonNullable<Dataset['cloudflare']> {
  const days = Array.from({ length: 14 }, (_, i) => {
    const users = 10 + i;
    return { date: addDays('2026-10-18', i - 13), users, events: users * 2, by: { client: { gui: { users, events: users * 2 } } } };
  });
  const series: CloudflareSeries = { schema: 1, dataset: RULE.dataset, days };
  return buildCloudflareData(RULE, series)!;
}

const withEvents = (events: EventRule[], base: Dataset): Dataset => ({ ...base, events });

describe('event marks on the README date charts', () => {
  it('draws a dashed line and an escaped label on each date chart the event falls in', async () => {
    const label = 'Posted on <r/selfhosted> & "x"';
    const dataset = withEvents([{ date: '2026-03-01', label }], await fixture());
    const files = renderCharts(dataset);
    for (const name of ['stars', 'downloads-per-day', 'downloads-total']) {
      for (const theme of ['light', 'dark']) {
        const svg = file(files, `charts/${name}-${theme}.svg`);
        expectWellFormed(svg);
        expect(svg).toContain('Posted on &lt;r/selfhosted&gt; &amp; &quot;x&quot;');
        expect(eventLines(svg)).toBe(1);
      }
    }
  });

  it('leaves out an event outside the chart days, and one whose chart is not listed', async () => {
    const dataset = withEvents(
      [
        { date: '2020-01-01', label: 'Too early' },
        { date: '2026-03-01', label: 'Stars only', charts: ['stars'] },
      ],
      await fixture(),
    );
    const files = renderCharts(dataset);
    for (const { path, content } of files) {
      expect(content).not.toContain('Too early');
      expect(content.includes('Stars only')).toBe(path.startsWith('charts/stars-'));
    }
  });

  it('puts labels on the rows above the plot, and drops the one past the last row', async () => {
    const labels = ['One', 'Two', 'Three', 'Four', 'Five'];
    const dataset = withEvents(
      labels.map((label) => ({ date: '2026-03-01', label })),
      await fixture(),
    );
    const svg = file(renderCharts(dataset), 'charts/stars-light.svg');
    expect(eventLines(svg)).toBe(5);
    for (const label of labels.slice(0, 4)) expect(svg).toContain(`>${label}</text>`);
    expect(svg).not.toContain('>Five</text>');
    // two rows on each side of the line: the first two labels share the row above the plot, the next two the row above that
    expect(labelY(svg, 'One')).toBe(labelY(svg, 'Two'));
    expect(labelY(svg, 'Three')).toBe(labelY(svg, 'Four'));
    expect(labelY(svg, 'Three')).toBeLessThan(labelY(svg, 'One') ?? 0);
  });

  it('keeps a chart without events exactly as it was', async () => {
    const base = await fixture();
    const files = renderCharts(base);
    expect(renderCharts(withEvents([], base))).toEqual(files);
    for (const { content } of files) expect(content).not.toContain('stroke-dasharray="3 3"');
  });

  it('draws an event on the npm weekly chart', async () => {
    const dataset = { ...withEvents([{ date: '2026-06-01', label: 'npm note' }, { date: '2020-01-01', label: 'Too early' }], await fixture()), npm: npm() };
    const svg = file(renderCharts(dataset), 'charts/npm-downloads-light.svg');
    expectWellFormed(svg);
    expect(svg).toContain('>npm note</text>');
    expect(svg).not.toContain('Too early');
    expect(eventLines(svg)).toBe(1);
  });

  it('draws an event on the Cloudflare daily users chart', async () => {
    const dataset = { ...withEvents([{ date: '2026-10-10', label: 'Cloud note' }], await fixture()), cloudflare: cloudflare() };
    const svg = file(renderCharts(dataset), 'charts/cloudflare-users-dark.svg');
    expectWellFormed(svg);
    expect(svg).toContain('>Cloud note</text>');
    expect(eventLines(svg)).toBe(1);
  });
});

describe('eventMarks', () => {
  it("keeps a label off the line of a nearby event", () => {
    const xs: Record<string, number> = { '2026-03-01': 200 };
    // the first label, right of its line at 200, would run over the second line at 206 + half its width
    xs['2026-03-05'] = 206 + Math.floor(textWidth('Launch') / 2);
    const events = [
      { date: '2026-03-01', label: 'Launch' },
      { date: '2026-03-05', label: 'Beta' },
    ];
    const box = { left: 60, right: 700, top: 60, bottom: 250 };
    const svg = eventMarks(events, (date) => xs[date], box, 'light').join('');
    expect(svg).toContain(`x1="${xs['2026-03-05'].toFixed(1)}"`);
    expect(svg).toContain('<text x="194.0" y="48.0" fill="');
    expect(svg).toContain('text-anchor="end">Launch</text>');
  });
});
