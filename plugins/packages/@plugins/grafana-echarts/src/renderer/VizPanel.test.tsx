import { render } from '@testing-library/react';
import React, { StrictMode } from 'react';
import { VizPanel } from '../../scripts/react/react';

const mockRender = jest.fn();
jest.mock('@grafana/viz-renderer/standalone', () => ({ render: (...args: unknown[]) => mockRender(...args) }), {
  virtual: true,
});

it('releases Strict Mode mounts and updates the surviving handle with the latest callbacks', () => {
  const first = { destroy: jest.fn() };
  const active = { destroy: jest.fn(), update: jest.fn() };
  mockRender.mockReturnValueOnce(first).mockReturnValueOnce(active);
  const initial = jest.fn();
  const latest = jest.fn();
  const panel = (spec: number, onComplete = latest) => (
    <StrictMode>
      <VizPanel spec={spec} onComplete={onComplete} />
    </StrictMode>
  );
  const { rerender, unmount } = render(panel(1, initial));
  expect(first.destroy).toHaveBeenCalledTimes(1);
  rerender(panel(1));
  rerender(panel(2));
  rerender(panel(3));
  expect(active.update.mock.calls).toEqual([[2], [3]]);
  const options = mockRender.mock.calls[1][2];
  options.onComplete({ state: { state: 'error' }, ms: 1 });
  options.onComplete({ state: { state: 'ready' }, ms: 2 });
  expect(initial).not.toHaveBeenCalled();
  expect(latest).toHaveBeenLastCalledWith({ state: { state: 'ready' }, ms: 2 });
  unmount();
  expect(active.destroy).toHaveBeenCalledTimes(1);
});
