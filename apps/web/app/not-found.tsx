import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="panel empty stack">
      <h1>ไม่พบหน้านี้</h1>
      <p>ที่อยู่อาจพิมพ์ผิด หรือหน้านี้ถูกย้ายไปแล้ว</p>
      <p>
        <Link className="button button-secondary" href="/tickets">กลับไปที่รายการใบแจ้งซ่อม</Link>
      </p>
    </main>
  );
}
