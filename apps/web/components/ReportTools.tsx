'use client';

import { toCsv } from '@repair/core';

type Cell = string | number | null;

// builds the file in the browser from rows the server page already has
export function CsvButton({ label, filename, rows }: { label: string; filename: string; rows: Cell[][] }) {
  function download() {
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <button type="button" className="button button-secondary" onClick={download} disabled={rows.length <= 1}>
      {label}
    </button>
  );
}

export function PrintButton() {
  return (
    <button type="button" className="button button-secondary" onClick={() => window.print()}>
      พิมพ์
    </button>
  );
}
