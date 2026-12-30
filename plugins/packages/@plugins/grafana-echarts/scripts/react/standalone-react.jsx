import { render } from '@grafana/viz-renderer/standalone';
import { useViz } from './useViz';

export function VizStandalone(props) {
  return useViz(render, props);
}
