import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { ErrorPanel } from './ErrorPanel';

test('explains the failure in Thai and retries on click', () => {
  const reset = vi.fn();
  render(<ErrorPanel error={new Error('fetch failed')} reset={reset} />);
  expect(screen.getByRole('heading', { name: 'เกิดข้อผิดพลาด' })).toBeTruthy();
  expect(screen.queryByText('fetch failed')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }));
  expect(reset).toHaveBeenCalledOnce();
});
