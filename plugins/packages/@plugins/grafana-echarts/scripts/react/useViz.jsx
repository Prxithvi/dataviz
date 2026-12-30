import React, { useLayoutEffect, useRef } from 'react';

export function useViz(render, { spec, className, style, onState, onComplete, measureWarmup = false }) {
  const element = useRef(null);
  const handle = useRef(null);
  const callbacks = useRef(null);
  useLayoutEffect(() => {
    callbacks.current = { onState, onComplete };
  });

  // React cannot unmount a nested root during the host commit. Queue both
  // destruction and creation so a remount never reuses a live container.
  useLayoutEffect(
    () => () => {
      const previous = handle.current;
      handle.current = null;
      if (previous) {
        queueMicrotask(() => previous.destroy());
      }
    },
    [render, measureWarmup]
  );

  useLayoutEffect(() => {
    if (handle.current) {
      handle.current.update(spec);
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) {
        return;
      }
      const current = render(element.current, spec, {
        measureWarmup,
        onState: (state) => {
          if (handle.current === current) {
            callbacks.current.onState?.(state);
          }
        },
        onComplete: (result) => {
          if (handle.current === current) {
            callbacks.current.onComplete?.(result);
          }
        },
      });
      handle.current = current;
    });
    return () => {
      cancelled = true;
    };
  }, [render, spec, measureWarmup]);
  return <div ref={element} className={className} style={style} />;
}
