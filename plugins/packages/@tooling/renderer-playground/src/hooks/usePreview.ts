import { useMemo, useState } from 'react';

import { useTheme2 } from '@grafana/ui';
import type { RenderCompletion } from '@grafana/viz-renderer/standalone/react';

import type { Snapshot } from '../utils/snapshot.ts';

export function usePreview(doc: string, data: Snapshot) {
  const {
    colors: { mode },
  } = useTheme2();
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
  const [spec, setSpec] = useState(request.spec);
  if (request.spec && request.spec !== spec) {
    setSpec(request.spec);
  }
  const [result, setResult] = useState<{ spec: unknown; completion: RenderCompletion }>();
  return {
    spec,
    onComplete: (completion: RenderCompletion) => setResult({ spec, completion }),
    timing: result && result.spec === spec && result.completion.state.state === 'ready' ? result.completion : undefined,
    problem: request.problem,
    description: request.spec?.panel.description,
  };
}
