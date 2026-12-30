import type { CSSProperties, ReactElement } from 'react';
import type { RenderState } from '@grafana/viz-renderer/standalone';

export interface RenderCompletion {
  state: RenderState;
  ms: number;
  warmupMs?: number;
}

export interface VizPanelProps {
  spec: unknown;
  className?: string;
  style?: CSSProperties;
  onState?: (state: RenderState) => void;
  onComplete?: (result: RenderCompletion) => void;
  measureWarmup?: boolean;
}

export declare function VizPanel(props: VizPanelProps): ReactElement;
