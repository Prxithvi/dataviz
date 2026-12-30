import { render } from '@testing-library/react';
import React, { StrictMode } from 'react';
import { Viz } from '../../scripts/react/react';
import { VizStandalone } from '../../scripts/react/standalone-react';

const mockShared = jest.fn();
const mockStandalone = jest.fn();
jest.mock('@grafana/viz-renderer', () => ({ render: (...args: unknown[]) => mockShared(...args) }), { virtual: true });
jest.mock('@grafana/viz-renderer/standalone', () => ({ render: (...args: unknown[]) => mockStandalone(...args) }), {
  virtual: true,
});

it.each([
  { Component: Viz, draw: mockShared },
  { Component: VizStandalone, draw: mockStandalone },
])('$Component.name mounts once in Strict Mode and releases the chosen renderer', async ({ Component, draw }) => {
  const active = { destroy: jest.fn(), update: jest.fn() };
  draw.mockReturnValue(active);
  const initial = jest.fn();
  const latest = jest.fn();
  const preview = (spec: number, onComplete = latest) => (
    <StrictMode>
      <Component spec={spec} onComplete={onComplete} />
    </StrictMode>
  );
  const { rerender, unmount } = render(preview(1, initial));
  await Promise.resolve();
  expect(draw).toHaveBeenCalledTimes(1);
  rerender(preview(1));
  rerender(preview(2));
  rerender(preview(3));
  expect(active.update.mock.calls).toEqual([[2], [3]]);
  const options = draw.mock.calls[0][2];
  options.onComplete({ state: { state: 'error' }, ms: 1 });
  options.onComplete({ state: { state: 'ready' }, ms: 2 });
  expect(initial).not.toHaveBeenCalled();
  expect(latest).toHaveBeenLastCalledWith({ state: { state: 'ready' }, ms: 2 });
  unmount();
  options.onComplete({ state: { state: 'ready' }, ms: 3 });
  await Promise.resolve();
  expect(latest).toHaveBeenCalledTimes(2);
  expect(active.destroy).toHaveBeenCalledTimes(1);
});
