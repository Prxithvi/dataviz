import { type PanelErrorSignal } from 'lib/components/panelErrorContext';
import { act } from '@testing-library/react';
import { useEffect, useLayoutEffect } from 'react';
import { fixtureSpec } from 'test/rendererFixtures';
import { ADAPTERS } from './adapters';
import { render } from './index';
import { type Prepared } from './prepare';

/** The props that the handle gives to the view, so that a test can give the signals of a chart. */
let view: {
  prepared: Prepared;
  onCommit: (prepared: Prepared) => void;
  onPanelError: PanelErrorSignal;
  onReady: () => void;
};

/** A view that commits its spec, and gives a panel error signal of `null` when it unmounts, as `DataIssueView` does. */
jest.mock('./RendererView', () => ({
  RendererView: (props: typeof view) => {
    view = props;
    useLayoutEffect(() => props.onCommit(props.prepared), [props]);
    useEffect(() => () => props.onPanelError(null), [props]);
    return null;
  },
}));

describe('RenderHandle', () => {
  // contract-rule: renderer.5
  it('does not call onState on destroy after a chart drew and then got a panel error', async () => {
    const onState = jest.fn();
    const el = document.createElement('div');
    let destroy = () => {};
    act(() => {
      const handle = render(el, fixtureSpec('smoke-timeseries'), { onState });
      destroy = () => handle.destroy();
    });
    view.onReady();
    view.onPanelError('Two fields have the name v.');
    await Promise.resolve();
    expect(onState.mock.calls.map(([state]) => state.state)).toEqual(['ready', 'error']);

    act(() => destroy());
    await Promise.resolve();
    expect(onState).toHaveBeenCalledTimes(2);
    expect(el.hasAttribute('data-viz-state')).toBe(false);
  });
});

it('drops queued completions after update and destroy', async () => {
  const onComplete = jest.fn();
  const spec = fixtureSpec('smoke-timeseries');
  const handle = render(document.createElement('div'), spec, { onComplete });
  await act(async () => handle.update(spec));
  view.onReady();
  act(() => handle.update(spec));
  await Promise.resolve();
  expect(onComplete).not.toHaveBeenCalled();
  view.onReady();
  act(() => handle.destroy());
  await Promise.resolve();
  expect(onComplete).not.toHaveBeenCalled();
});

it('retries warm-up after a failed repeat and measures each variant once', async () => {
  const onComplete = jest.fn();
  const spec = fixtureSpec('smoke-timeseries');
  const handle = render(document.createElement('div'), spec, { onComplete, measureWarmup: true });
  const ready = () =>
    act(async () => {
      view.onReady();
    });
  await act(async () => handle.update(spec));
  await ready();
  expect(onComplete).not.toHaveBeenCalled();
  view.onPanelError('Invalid data');
  await Promise.resolve();
  expect(onComplete.mock.calls[0][0].state.state).toBe('error');
  const bar = { ...spec, panel: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'bar' } } };
  for (const next of [spec, bar]) {
    act(() => handle.update(next));
    await ready();
    await ready();
    expect(onComplete.mock.lastCall[0]).toMatchObject({
      state: { state: 'ready' },
      warmupMs: expect.any(Number),
      ms: expect.any(Number),
    });
  }
  act(() => handle.update(spec));
  await ready();
  expect(onComplete).toHaveBeenCalledTimes(4);
  expect(onComplete.mock.lastCall[0].warmupMs).toBeUndefined();
  act(() => handle.destroy());
});

it('skips variant lookup unless both completion and warm-up are enabled', async () => {
  const variant = jest.spyOn(ADAPTERS['grafana-echartscartesian-panel'], 'warmupVariant');
  const spec = fixtureSpec('smoke-timeseries');
  const onComplete = jest.fn();
  try {
    for (const options of [undefined, { measureWarmup: true }, { onComplete }]) {
      const handle = render(document.createElement('div'), spec, options);
      await act(async () => handle.update(spec));
      view.onReady();
      await Promise.resolve();
      act(() => handle.destroy());
    }
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(variant).not.toHaveBeenCalled();
  } finally {
    variant.mockRestore();
  }
});
