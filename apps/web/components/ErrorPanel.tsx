'use client';

import Link from 'next/link';

// the server's message may hold internals, so it is never shown; the digest matches the line in the server log
export function ErrorPanel({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="panel empty stack" role="alert">
      <h1>เกิดข้อผิดพลาด</h1>
      <p>โหลดหน้านี้ไม่สำเร็จ อาจเป็นเพราะการเชื่อมต่อขัดข้องชั่วคราว ลองใหม่อีกครั้ง หากยังไม่ได้ให้แจ้งผู้ดูแลระบบ</p>
      {error.digest && <p className="field-hint">รหัสอ้างอิง {error.digest}</p>}
      <p>
        <button type="button" className="button" onClick={reset}>
          ลองใหม่
        </button>
      </p>
      <p>
        <Link className="button button-secondary" href="/tickets">กลับไปที่รายการใบแจ้งซ่อม</Link>
      </p>
    </div>
  );
}
