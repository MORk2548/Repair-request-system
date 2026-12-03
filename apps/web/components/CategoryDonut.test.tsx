import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { CategoryDonut } from './CategoryDonut';

const slices = [
  { name: 'คอมพิวเตอร์', color: '#3B82F6', count: 2 },
  { name: 'เครื่องพิมพ์', color: '#64748B', count: 1 },
  { name: 'อื่น ๆ', color: '#10B981', count: 1 },
];

test('each category gets a share of the ring that starts where the last one ended', () => {
  const { container } = render(<CategoryDonut slices={slices} />);
  const rings = [...container.querySelectorAll('circle')];
  expect(rings.map((c) => c.getAttribute('stroke-dasharray'))).toEqual(['50 50', '25 75', '25 75']);
  expect(rings.map((c) => c.getAttribute('stroke-dashoffset'))).toEqual(['0', '-50', '-75']);
});

test('the legend names every category with its count', () => {
  render(<CategoryDonut slices={slices} />);
  expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
    'คอมพิวเตอร์ 2',
    'เครื่องพิมพ์ 1',
    'อื่น ๆ 1',
  ]);
});

test('categories that share a color each get their own, and a unique color is kept', () => {
  const { container } = render(
    <CategoryDonut
      slices={[
        { name: 'ก', color: '#2563EB', count: 3 },
        { name: 'ข', color: '#2563eb', count: 2 },
        { name: 'ค', color: '#2563EB', count: 1 },
      ]}
    />,
  );
  const strokes = [...container.querySelectorAll('circle')].map((c) => c.getAttribute('stroke'));
  expect(strokes[0]).toBe('#2563EB');
  expect(new Set(strokes).size).toBe(3);
});

test('a spare color never copies the color another category chose', () => {
  const { container } = render(
    <CategoryDonut
      slices={[
        { name: 'ก', color: '#2563EB', count: 3 },
        { name: 'ข', color: '#2563EB', count: 2 },
        { name: 'ค', color: '#1D4ED8', count: 1 },
      ]}
    />,
  );
  const strokes = [...container.querySelectorAll('circle')].map((c) => c.getAttribute('stroke'));
  expect(strokes[2]).toBe('#1D4ED8');
  expect(new Set(strokes).size).toBe(3);
});
