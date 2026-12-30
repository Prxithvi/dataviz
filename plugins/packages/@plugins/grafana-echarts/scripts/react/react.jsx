import React, { useLayoutEffect, useRef } from 'react';
import { render } from '@grafana/viz-renderer/standalone';

export function VizPanel({ spec, className, style, onState, onComplete, measureWarmup = false }) {
  const element = useRef(null);
  const handle = useRef(null);
  const callbacks = useRef(null);
  useLayoutEffect(() => {
    callbacks.current = { onState, onComplete };
  });
  useLayoutEffect(
    () => () => {
      handle.current?.destroy();
      handle.current = null;
    },
    [measureWarmup]
  );
  useLayoutEffect(() => {
    if (handle.current) {
      handle.current.update(spec);
    } else {
      handle.current = render(element.current, spec, {
        measureWarmup,
        onState: (state) => callbacks.current.onState?.(state),
        onComplete: (result) => callbacks.current.onComplete?.(result),
      });
    }
  }, [spec, measureWarmup]);
  return <div ref={element} className={className} style={style} />;
}
