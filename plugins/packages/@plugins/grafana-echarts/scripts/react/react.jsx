import { render } from '@grafana/viz-renderer';
import { useViz } from './useViz';

export function Viz(props) {
  return useViz(render, props);
}
