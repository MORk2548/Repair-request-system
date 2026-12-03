import { render } from '@testing-library/react';
import { expect , test } from 'vitest';
import { MonthBars } from './MonthBars';

const months = [
    { label: 'ต.ค.', count: 0 },
    { label: 'พ.ย.', count: 3 },
    { label: 'ธ.ค.', count: 1 },
];

test('the busiest month gets the tallest bar and an empty month none', () => {
    const { container } = render(<MonthBars months={months} />); 
    const height = [...container.querySelectorAll('rect')].map((r) => r.getAttribute('height'));
    expect(height).toEqual(['0', '180', '60']);
});

test('every month is labelled under its bar', () => {
    const { container } = render(<MonthBars months={months} />);
    const labels = [...container.querySelectorAll('text')].map((t) => t.textContent);
    expect(labels).toEqual(['ต.ค. 69', 'พ.ย. 69', 'ธ.ค. 69']);
});