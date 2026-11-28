'use client';

import { importEquipment, type ImportResult } from '@repair/api';
import { equipmentCsvTemplate, parseEquipmentCsv, type CsvError } from '@repair/core';
import { useState, type ChangeEvent } from 'react';
import { ActionError, useAction } from './useAction';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

// admins only: rows with problems in the file are listed and nothing is sent until the file is clean
export function EquipmentImport() {
  const { pending, error, run } = useAction();
  const [problems, setProblems] = useState<CsvError[]>([]);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setResult(null);
    const { rows, errors } = parseEquipmentCsv(await file.text());
    setProblems(errors);
    if (errors.length > 0) return;
    await run(async (db) => setResult(await importEquipment(db, rows)));
  }

  return (
    <section className="stack" aria-labelledby="import-heading">
      <h2 id="import-heading">นำเข้าจากไฟล์ CSV</h2>
      <p className="field-hint">
        ใช้ไฟล์ CSV (UTF-8) ที่หัวคอลัมน์ตรงกับแบบฟอร์ม วันที่ใช้รูปแบบ ปปปป-ดด-วว แบบ ค.ศ. แถวที่ SN มีอยู่แล้ว หรือไม่มี SN แต่ชื่อและประเภทซ้ำ
        จะถูกข้าม นำเข้าไฟล์เดิมซ้ำจึงไม่เพิ่มรายการซ้ำ
      </p>
      <div className="actions">
        <button type="button" className="button button-secondary" onClick={() => download('แบบฟอร์มนำเข้าอุปกรณ์.csv', equipmentCsvTemplate())}>
          ดาวน์โหลดแบบฟอร์มนำเข้า
        </button>
        <label className="button">
          นำเข้า CSV
          <input type="file" accept=".csv,text/csv" className="visually-hidden" disabled={pending} onChange={(e) => void choose(e)} />
        </label>
      </div>
      <ActionError error={error} />
      {problems.length > 0 && (
        <div className="alert alert-error" role="alert">
          <p>ไฟล์มีข้อผิดพลาด ยังไม่ได้นำเข้า กรุณาแก้แล้วเลือกไฟล์ใหม่</p>
          <ul>
            {problems.map((p) => (
              <li key={`${p.line}-${p.message}`}>
                บรรทัด {p.line}: {p.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {result && (
        <div className="alert alert-success" role="status">
          <p>
            นำเข้าแล้ว {result.inserted} รายการ{result.skipped.length > 0 && ` ข้าม ${result.skipped.length} รายการ`}
          </p>
          {result.skipped.length > 0 && (
            <ul>
              {result.skipped.map((s) => (
                <li key={s.line}>
                  บรรทัด {s.line}: {s.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
