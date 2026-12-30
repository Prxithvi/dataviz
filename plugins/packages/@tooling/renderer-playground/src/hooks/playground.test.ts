import { act, renderHook, waitFor } from '@testing-library/react';

import { viewUrl } from '../utils/links.ts';
import { usePreview } from './usePreview.ts';
import { useViewUrl } from './useViewUrl.ts';

jest.mock('@grafana/ui', () => ({ useTheme2: () => ({ colors: { mode: 'dark' } }) }));
jest.mock('../utils/links.ts', () => ({ viewUrl: jest.fn() }));

const data = { range: { from: 1, to: 2 }, capturedAt: 2, results: {} };

test('an earlier URL failure cannot erase a newer link', async () => {
  let fail!: () => void;
  jest
    .mocked(viewUrl)
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        })
    )
    .mockResolvedValueOnce(new URL('/#latest', location.href));
  const { result, rerender } = renderHook((doc: string) => useViewUrl(0, doc, data, 'Shared snapshot', false), {
    initialProps: 'old',
  });
  rerender('new');
  await waitFor(() => expect(location.hash).toBe('#latest'));
  await act(async () => fail());
  expect(location.hash).toBe('#latest');
  expect(result.current).toBe('');
});

afterEach(() => {
  history.replaceState(null, '', '/');
});

test('invalid edits preserve the last valid spec until recovery', () => {
  const spec = { specVersion: 1, panel: { type: 'table' } };
  const { result, rerender } = renderHook((doc: string) => usePreview(doc, data), { initialProps: '' });
  expect(result.current.spec).toBeUndefined();
  rerender(JSON.stringify(spec));
  const valid = result.current.spec;
  expect(valid).toEqual({ ...spec, data, theme: 'dark' });
  rerender('{}');
  expect(result.current.problem).toContain('specVersion');
  expect(result.current.spec).toBe(valid);
  rerender(JSON.stringify({ ...spec, panel: { ...spec.panel, description: 'Orders' } }));
  expect(result.current.problem).toBeUndefined();
  expect(result.current.description).toBe('Orders');
});
