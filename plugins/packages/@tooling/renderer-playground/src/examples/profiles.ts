import type { Example } from './catalog.ts';
import { labels, numbers } from './columns.ts';

// The files that tests-profile/charts.spec.ts of grafana-echarts writes. build.ts lists them. The node tests have no list.
declare const PROFILES: string[];

export interface Recording {
  commit: string;
  date: string;
  level: number[];
  label: string[];
  value: number[];
  self: number[];
}

const pluginFrame = / ((?:lib|modules|editor)\/\S+):(\d+)$/;

/** The CPU time of each function of the plugin, without its callees, and its source at the recorded commit. */
export function pluginFunctions({ commit, label, self }: Recording) {
  const source = `https://github.com/grafana/dataviz/blob/${commit}/plugins/packages/@plugins/grafana-echarts/src/`;
  const functions = new Map<string, { name: string; time: number; href: string }>();
  for (const [row, name] of label.entries()) {
    const frame = pluginFrame.exec(name);
    if (frame) {
      const item = functions.get(name) ?? { name, time: 0, href: `${source}${frame[1]}#L${frame[2]}` };
      item.time += self[row];
      functions.set(name, item);
    }
  }
  return [...functions.values()].sort((a, b) => b.time - a.time);
}

export const profiles = (typeof PROFILES === 'undefined' ? [] : PROFILES).map((file) => {
  const example: Example = {
    group: 'Chart profiles',
    label: file.replace('.json', ''),
    description: 'CPU time of 10 refreshes in Grafana',
    kind: 'flamegraph',
    options: { legend: { showLegend: false } },
    async load() {
      if (!example.recording) {
        const response = await fetch(`./profiles/${file}`);
        if (!response.ok) {
          throw new Error(`${file}: ${response.status}`);
        }
        example.recording = await response.json();
      }
    },
    columns() {
      const { level, label, value, self } = example.recording!;
      const time = { unit: 'µs' };
      return [
        numbers('level', level),
        labels('label', label),
        { ...numbers('value', value), config: time },
        { ...numbers('self', self), config: time },
      ];
    },
  };
  return example;
});
