import { type PanelErrorSignal } from 'lib/components/panelErrorContext';
import { act } from '@testing-library/react';
import { useEffect, useLayoutEffect } from 'react';
import { fixtureSpec } from 'test/rendererFixtures';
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
  it('completes each requested draw once and drops superseded or destroyed requests', async () => {
    const spec = fixtureSpec('smoke-timeseries');
    const onComplete = jest.fn();
    const onState = jest.fn();
    let handle!: ReturnType<typeof render>;
    act(() => {
      handle = render(document.createElement('div'), spec, { onComplete, onState });
    });
    view.onReady();
    view.onReady();
    await Promise.resolve();
    act(() => handle.update(spec));
    view.onReady();
    act(() => handle.update(spec));
    view.onReady();
    await Promise.resolve();
    expect(onState).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls.map(([result]) => result.state.state)).toEqual(['ready', 'ready']);
    act(() => handle.update(spec));
    view.onReady();
    act(() => handle.destroy());
    await Promise.resolve();
    expect(onComplete).toHaveBeenCalledTimes(2);
  });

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
