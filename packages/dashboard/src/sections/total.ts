// Total downloads over time: each group's cumulative count per UTC day, dashed where estimated and solid once
// measured, with a ring where one group overtakes another. A zoomable chart like the estimated one, and a table of month ends.

import { animates, cumulativeDownloads, type Dataset } from '@github-stats-action/core';
import { dayAxis, longDate } from '../days';
import { dayEvents } from '../events';
import { esc, f0 } from '../format';
import { countedGroups, isEstimatedDay, monthEnds, onlyEstimated } from '../model';
import { colorVar } from '../palette';
import { legendHtml, makeSection, type Section } from './common';
import { wireDailyChart } from './daily-chart';

export function downloadsTotal(d: Dataset): Section {
  const total = cumulativeDownloads(d);
  const groups = countedGroups(d);
  const series = groups.map((g) => total.groups[g.name] ?? []);
  const n = Math.max(0, ...series.map((s) => s.length));
  if (n === 0) return { el: makeSection('<div><h2>Total downloads over time</h2><p class="note">Nothing to show yet.</p></div>') };
  const axis = dayAxis(total.start);
  const { measuredFrom } = total;
  const label = (name: string): string => groups.find((g) => g.name === name)?.label ?? name;
  const crossings = total.crossings;
  const estimatedOnly = onlyEstimated(measuredFrom, n);

  const tags = (measuredFrom > 0 ? '<span class="est">estimated</span>' : '') + (estimatedOnly ? '' : '<span class="est meas">measured</span>');
  const lead = measuredFrom === 0
    ? 'Cumulative downloads per group at the end of each UTC day, from the daily snapshots.'
    : estimatedOnly
      ? "Cumulative downloads per group at the end of each UTC day, estimated: each release's downloads spread over its live window."
      : `Cumulative downloads per group at the end of each UTC day. Before the first snapshot on ${axis.long(measuredFrom)} the lines are dashed: each release's downloads spread over its live window, scaled to meet that snapshot's count. From then on they follow the daily snapshots.`;
  // the note names the latest three crossings; the rings mark them all
  const overtook = crossings.slice(-3).map((c) => ` ${esc(label(c.ahead))} overtook ${esc(label(c.behind))} on ${longDate(c.date)}${c.estimated ? ', estimated' : ''}.`).join('');
  const note = `${lead}${overtook} Hover for a day. Drag the strip below to choose the range; wheel or pinch over the chart to zoom, double-click to reset.`;

  // one row per month, its last day; the latest day closes the last month
  const rows = monthEnds(total.start, n);
  const table = `<thead><tr><th>Day</th>${groups.map((g) => `<th>${esc(g.label)}</th>`).join('')}<th>Source</th></tr></thead><tbody>` +
    rows.map((i) => `<tr><td>${esc(axis.long(i))}</td>${series.map((s) => `<td>${f0(s[i] ?? 0)}</td>`).join('')}<td>${isEstimatedDay(measuredFrom, i) ? 'Estimated' : 'Measured'}</td></tr>`).join('') +
    '</tbody>';
  const el = makeSection(
    `<div><h2>Total downloads over time${tags}</h2><p class="note">${note}</p></div>` +
    `<div class="presets"><span class="group" data-presets></span></div>` +
    legendHtml(groups.map((g) => ({ label: g.label, color: colorVar(g) }))) +
    `<div class="scroll"><svg data-chart role="img" aria-label="Cumulative downloads over time, by group"></svg></div>` +
    `<div class="scroll"><svg data-strip role="img" aria-label="Overview of the whole series with the range shown above"></svg></div>` +
    `<details><summary>Table view</summary><div class="scroll"><table>${table}</table></div></details>`,
  );
  const redraw = wireDailyChart(el, {
    start: total.start,
    series: groups.map((g, j) => ({ label: g.label, color: colorVar(g), values: series[j] ?? [] })),
    stacked: false,
    directLabels: true,
    id: 'total',
    animate: animates(d.charts, 'downloads-total'),
    dashedBefore: measuredFrom > 0 ? measuredFrom : undefined,
    events: dayEvents(d.events, 'downloads-total', axis, 0, n - 1),
    marker: measuredFrom > 0 && !estimatedOnly ? { index: measuredFrom, label: `Measured from ${axis.short(measuredFrom)}` } : undefined,
    rings: crossings.map((c) => ({ index: c.index, series: groups.findIndex((g) => g.name === c.ahead) })),
    describe: (v, i) => f0(v) + (isEstimatedDay(measuredFrom, i) ? ' (est.)' : ''),
  });
  return { el, redraw };
}
