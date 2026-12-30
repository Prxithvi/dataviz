import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useTheme2 } from '@grafana/ui';
import { type RenderHandle, type RenderState, render } from '@grafana/viz-renderer/standalone';

import type { Snapshot } from '../utils/snapshot.ts';

export function usePreview(doc: string, data: Snapshot) {
  const chart = useRef<HTMLDivElement>(null);
  const handle = useRef<RenderHandle>(null);
  const {
    colors: { mode },
  } = useTheme2();
  const [state, setState] = useState<RenderState>();
  const request = useMemo(() => {
    try {
      const draft = JSON.parse(doc);
      if (draft?.specVersion !== 1 || !draft.panel?.type || 'data' in draft) {
        return { problem: 'Use specVersion 1 and panel.type. Edit query results in Edit or paste data.' };
      }
      return { spec: { ...draft, data, theme: mode } };
    } catch (error) {
      return { problem: error instanceof Error ? error.message : String(error) };
    }
  }, [doc, data, mode]);
  const active = useRef<typeof request | undefined>(undefined);
  const [result, setResult] = useState<{
    request: typeof request;
    timing?: { ms: number; warmupMs?: number };
    problem?: string;
  }>();
  const current = result?.request === request ? result : undefined;
  useLayoutEffect(
    () => () => {
      handle.current?.destroy();
      handle.current = null;
    },
    []
  );
  useEffect(() => {
    const element = chart.current;
    if (!(element && request.spec)) {
      return;
    }
    const { spec } = request;
    active.current = request;
    try {
      if (handle.current) {
        handle.current.update(spec);
      } else {
        const options = {
          onState: setState,
          measureWarmup: true,
          onComplete: ({ state, ms, warmupMs }: { state: RenderState; ms: number; warmupMs?: number }) => {
            if (active.current && state.state === 'ready') {
              setResult({ request: active.current, timing: { ms, warmupMs } });
            }
          },
        };
        handle.current = render(element, spec, options);
      }
    } catch (e) {
      // Only the imperative renderer can report a synchronous failure for this request.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setResult({ request, problem: e instanceof Error ? e.message : String(e) });
    }
    return () => {
      active.current = undefined;
    };
  }, [request]);
  return {
    chart,
    state,
    timing: current?.timing,
    problem: request.problem ?? current?.problem,
    description: request.spec?.panel.description,
  };
}
