import type { RenderOptions as ContractOptions, RenderState } from '@grafana/viz-contract/renderer-api';
import type { TimingOptions } from './timing';

export type RenderOptions = ContractOptions & TimingOptions<RenderState>;
