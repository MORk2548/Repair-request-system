import { render } from '@testing-library/react';
import { expect, test } from 'vitest';
import { MonthBars } from './MonthBars';

const months = [
  { label: 'ต.ค. 69', count: 0 },
  { label: 'พ.ย. 69', count: 3 },
  { label: 'ธ.ค. 69', count: 1 },
];

test('the busiest month gets the tallest bar and an empty month none', () => {
  const { container } = render(<MonthBars months={months} />);
  const heights = [...container.querySelectorAll('rect')].map((r) => r.getAttribute('height'));
  expect(heights).toEqual(['0', '180', '60']);
});

test('every month is labelled under its bar', () => {
  const { container } = render(<MonthBars months={months} />);
  const labels = [...container.querySelectorAll('text')].map((t) => t.textContent);
  expect(labels).toEqual(['ต.ค. 69', 'พ.ย. 69', 'ธ.ค. 69']);
});