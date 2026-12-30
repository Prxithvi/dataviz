import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { join } from 'node:path';
import { expect, test } from '@grafana/plugin-e2e';
import { flameGraphColumns, foldedStacks } from './foldedStacks';

// Records a CPU profile of each chart type and pushes it to the Pyroscope of the LGTM stack. See lgtm/README.md.

// With this directory, the refresh profile of each chart goes to a JSON file there, and nothing goes to Pyroscope.
// The renderer playground reads the files (src/examples/profiles.ts).
const PROFILE_DIR = process.env.PROFILE_DIR;
const PYROSCOPE_URL = process.env.PYROSCOPE_URL || `http://127.0.0.1:${process.env.PYROSCOPE_PORT || 4040}`;
const BRANCH =
  process.env.PROFILE_BRANCH || execFileSync('git', ['branch', '--show-current']).toString().trim() || 'detached';
const REFRESHES = 10;
const HOVER_STEPS = 60;

// One provisioned panel for each chart type. A different panel breaks the comparison with older profiles.
const charts = [
  { chart: 'bar', fileName: 'dashboard.json', id: '9' },
  { chart: 'boxplot', fileName: 'candlestick-boxplot.json', id: '7' },
  { chart: 'candlestick', fileName: 'candlestick-boxplot.json', id: '3' },
  { chart: 'chord', fileName: 'relations/performance-limits.json', id: '9' },
  { chart: 'effectScatter', fileName: 'cartesian/cartesian-scatter-number-x.json', id: '3' },
  { chart: 'flamegraph', fileName: 'hierarchy.json', id: '31' },
  { chart: 'funnel', fileName: 'part-to-whole/funnel.json', id: '1' },
  { chart: 'gauge', fileName: 'gauge/gauge-basics.json', id: '6' },
  { chart: 'geo', fileName: 'geo/markers.json', id: '11' },
  { chart: 'graph', fileName: 'relations/performance-limits.json', id: '1' },
  { chart: 'heatmap', fileName: 'heatmap-core-parity-dense-cells.json', id: '2' },
  { chart: 'histogram', fileName: 'cartesian/cartesian-histogram-parity.json', id: '8' },
  { chart: 'line', fileName: 'performance.json', id: '4' },
  { chart: 'parallel', fileName: 'multivariate/parallel-basic.json', id: '1' },
  { chart: 'pie', fileName: 'part-to-whole/pie-sort.json', id: '1' },
  { chart: 'radar', fileName: 'multivariate/radar-basic.json', id: '1' },
  { chart: 'sankey', fileName: 'relations/performance-limits.json', id: '7' },
  { chart: 'scatter', fileName: 'performance.json', id: '13' },
  { chart: 'stat', fileName: 'stat/stat-basics.json', id: '5' },
  { chart: 'state-timeline', fileName: 'timeline/timeline-core-parity.json', id: '3' },
  { chart: 'status-history', fileName: 'timeline/status-history-core-parity.json', id: '100' },
  { chart: 'sunburst', fileName: 'hierarchy.json', id: '29' },
  { chart: 'themeRiver', fileName: 'stream/themeriver-basic.json', id: '1' },
  { chart: 'treemap', fileName: 'hierarchy.json', id: '5' },
];

// Grafana serves the source maps of its own scripts and of the plugin. A script without one keeps its minified names.
const maps = new Map<string, Promise<SourceMap | undefined>>();
const loadMap = (url: string) => {
  const mapUrl = `${url.replace(/\?.*$/, '')}.map`;
  if (!maps.has(mapUrl)) {
    maps.set(
      mapUrl,
      fetch(mapUrl)
        .then(async (response) => (response.ok ? new SourceMap(await response.json()) : undefined))
        .catch(() => undefined)
    );
  }
  return maps.get(mapUrl)!;
};

/** https://grafana.com/docs/pyroscope/latest/reference-server-api/#ingest */
async function push(folded: string, from: number, until: number, labels: Record<string, string>) {
  const pairs = Object.entries(labels).map(([name, value]) => `${name}=${value}`);
  const query = new URLSearchParams({
    // The `.cpu` suffix sets the profile type. Pyroscope removes it from the service name.
    name: `echarts-e2e.cpu{${pairs.join(',')}}`,
    from: String(Math.floor(from / 1000)),
    until: String(Math.ceil(until / 1000)),
    format: 'folded',
    // The values are microseconds.
    sampleRate: '1000000',
  });
  const response = await fetch(`${PYROSCOPE_URL}/ingest?${query}`, { method: 'POST', body: folded });
  expect(response.ok, `Pyroscope: ${response.status} ${await response.text()}`).toBe(true);
}

function writeProfile(dir: string, chart: string, folded: string) {
  const commit = execFileSync('git', ['rev-parse', 'HEAD']).toString().trim();
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, `${chart}.json`),
    JSON.stringify({ commit, date: new Date().toISOString(), ...flameGraphColumns(folded) })
  );
}

for (const { chart, fileName, id } of charts) {
  test(chart, async ({ page, gotoDashboardPage, readProvisionedDashboard }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });

    const record = async <T>(phase: string, action: () => Promise<T>): Promise<T> => {
      if (PROFILE_DIR && phase !== 'refresh') {
        return action();
      }
      const from = Date.now();
      await cdp.send('Profiler.start');
      const result = await action();
      const { profile } = await cdp.send('Profiler.stop');
      const until = Date.now();
      const folded = await foldedStacks(profile, loadMap);
      if (PROFILE_DIR) {
        writeProfile(PROFILE_DIR, chart, folded);
      } else {
        await push(folded, from, until, { chart, phase, branch: BRANCH });
      }
      return result;
    };

    const { uid } = await readProvisionedDashboard({ fileName });
    const { dashboard, canvas } = await record('load', async () => {
      const dashboard = await gotoDashboardPage({ uid, queryParams: new URLSearchParams({ viewPanel: id }) });
      const canvas = dashboard.getPanelById(id).locator.locator('canvas').first();
      await expect(canvas).toBeVisible();
      // The entry animation of ECharts takes one second.
      await page.waitForTimeout(1000);
      return { dashboard, canvas };
    });

    await record('refresh', async () => {
      for (let count = 0; count < REFRESHES; count++) {
        await dashboard.refreshDashboard();
        // Not a wait for the query: TestData makes some frames in the browser. The profile does not contain the idle time.
        await page.waitForTimeout(300);
      }
    });

    await record('hover', async () => {
      const box = (await canvas.boundingBox())!;
      for (let step = 0; step < HOVER_STEPS; step++) {
        const part = (step + 0.5) / HOVER_STEPS;
        await page.mouse.move(box.x + box.width * part, box.y + box.height * part);
        await page.evaluate(() => new Promise(requestAnimationFrame));
      }
    });
  });
}
