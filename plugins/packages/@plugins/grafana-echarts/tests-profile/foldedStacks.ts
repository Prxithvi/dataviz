import type { SourceMap } from 'node:module';
import type { CDPSession } from '@playwright/test';

const stopProfiler = async (cdp: CDPSession) => (await cdp.send('Profiler.stop')).profile;
/** https://chromedevtools.github.io/devtools-protocol/tot/Profiler/#type-Profile */
type CpuProfile = Awaited<ReturnType<typeof stopProfiler>>;
type CallFrame = CpuProfile['nodes'][number]['callFrame'];
type LoadMap = (url: string) => Promise<SourceMap | undefined>;

/**
 * `render echarts/lib/chart/line/LineView.js:480`: the original name and position if the script has a source map.
 * A compiler helper such as `_object_spread` has no entry in the source map, so it gets the file and line of the code
 * before it.
 */
async function frameName({ functionName, url, lineNumber, columnNumber }: CallFrame, loadMap: LoadMap) {
  const entry = url ? (await loadMap(url))?.findEntry(lineNumber, columnNumber) : undefined;
  const original = entry && 'originalSource' in entry ? entry : undefined;
  const name = original?.name || functionName || '(anonymous)';
  const source = original?.originalSource ?? url;
  if (!source) {
    return name;
  }
  // The package path without the pnpm store and the webpack prefix.
  const file = source
    .replace(/\?.*$/, '')
    .replace(/^.*\/node_modules\//, '')
    .replace(/^(webpack:\/\/[^/]*\/|https?:\/\/[^/]*\/)(\.\/)?/, '');
  // React calls itself for each component level. One frame for all of them keeps the chart code near the top.
  return file.startsWith('react-dom/') ? 'react-dom' : `${name} ${file}:${(original?.originalLine ?? lineNumber) + 1}`;
}

/**
 * One `frame;frame;frame <microseconds>` line for each stack, without the idle time.
 * https://github.com/brendangregg/FlameGraph#2-fold-stacks
 */
export async function foldedStacks({ nodes, samples = [], timeDeltas = [] }: CpuProfile, loadMap: LoadMap) {
  const selfTime = new Map<number, number>();
  // A delta is the time before its sample, so the time of a sample is the next delta.
  samples.forEach((id, index) => selfTime.set(id, (selfTime.get(id) ?? 0) + Math.max(0, timeDeltas[index + 1] ?? 0)));

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const lines: string[] = [];
  const visit = async (id: number, parents: string[]): Promise<void> => {
    const { callFrame, children = [] } = byId.get(id)!;
    if (callFrame.functionName === '(idle)') {
      return;
    }
    let stack = parents;
    if (callFrame.functionName !== '(root)') {
      // `;` separates the frames.
      const name = (await frameName(callFrame, loadMap)).replace(/[;\n]/g, ' ');
      stack = name === 'react-dom' && parents.at(-1) === name ? parents : [...parents, name];
    }
    const time = selfTime.get(id) ?? 0;
    if (time > 0 && stack.length > 0) {
      lines.push(`${stack.join(';')} ${time}`);
    }
    for (const child of children) {
      await visit(child, stack);
    }
  };
  await visit(nodes[0].id, []);
  return lines.join('\n');
}

/**
 * The columns of a flame graph frame, in microseconds. It adds the stacks that have the same frames together.
 * https://grafana.com/docs/grafana/latest/visualizations/panels-visualizations/visualizations/flame-graph/#data-api
 */
export function flameGraphColumns(folded: string) {
  type Node = { value: number; self: number; children: Map<string, Node> };
  const newNode = (): Node => ({ value: 0, self: 0, children: new Map() });
  const root = newNode();
  for (const line of folded.split('\n')) {
    const end = line.lastIndexOf(' ');
    const time = Number(line.slice(end + 1));
    let node = root;
    node.value += time;
    for (const name of line.slice(0, end).split(';')) {
      const child = node.children.get(name) ?? newNode();
      node.children.set(name, child);
      child.value += time;
      node = child;
    }
    node.self += time;
  }

  const columns = { level: [] as number[], label: [] as string[], value: [] as number[], self: [] as number[] };
  const visit = (label: string, { value, self, children }: Node, level: number) => {
    columns.level.push(level);
    columns.label.push(label);
    columns.value.push(value);
    columns.self.push(self);
    children.forEach((child, name) => visit(name, child, level + 1));
  };
  visit('total', root, 0);
  return columns;
}
