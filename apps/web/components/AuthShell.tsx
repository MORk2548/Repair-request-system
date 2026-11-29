import type { ReactNode } from 'react';

const WRENCH =
  'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z';

const Wrench = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d={WRENCH} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// the sign-in and set-password pages: a navy art panel on the left (hidden on phones), the form on the right
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="guest">
      <aside className="guest-art" aria-hidden="true">
        <span className="art-icon">
          <Wrench />
        </span>
        <div className="guest-art-copy">
          <span className="eyebrow">ระบบบริหารงานซ่อมบำรุง</span>
          <p className="guest-art-title">
            ทุกปัญหา
            <br />
            มีคนดูแล
          </p>
          <p>แจ้ง ติดตาม และจัดการงานซ่อมในที่เดียว เพื่อให้ทุกพื้นที่พร้อมใช้งานเสมอ</p>
        </div>
      </aside>
      <main className="guest-panel">
        <div className="guest-brand">
          <span className="brand-mark">
            <Wrench />
          </span>
          <span>
            <b>ระบบแจ้งซ่อม</b>
            <small>แจ้งและติดตามงานซ่อม</small>
          </span>
        </div>
        <div className="guest-form">{children}</div>
      </main>
    </div>
  );
}
