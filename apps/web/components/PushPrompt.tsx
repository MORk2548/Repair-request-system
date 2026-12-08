'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createBrowserDb } from '../lib/supabase-browser';
import { enablePush, readPushState, type PushState } from '../lib/webPush';
import { toast } from './Toast';

const DISMISSED_KEY = 'push_prompt_dismissed_at';
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

const snoozed = () => Date.now() - Number(localStorage.getItem(DISMISSED_KEY) ?? 0) < SNOOZE_MS;

// the settings page has PushToggle, which explains every other state
export function PushPrompt() {
  const onSettings = usePathname() === '/settings';
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (snoozed()) return;
    readPushState(createBrowserDb()).then(setState, () => setState(null));
  }, []);

  if (onSettings || (state !== 'off' && state !== 'home-screen')) return null;

  function later() {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    setState(null);
  }

  async function enable() {
    setBusy(true);
    setError(null);
    try {
      const next = await enablePush(createBrowserDb());
      setState(next);
      if (next === 'on') toast('เปิดการแจ้งเตือนบนอุปกรณ์นี้แล้ว');
    } catch {
      setError('เปิดการแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="push-prompt no-print" aria-labelledby="push-prompt-heading">
      <div>
        <h2 id="push-prompt-heading">แจ้งเตือนขึ้นหน้าจอ</h2>
        <p>
          {state === 'off'
            ? 'เปิดไว้แล้วจะรู้ทันทีเมื่อมีงานใหม่หรือใบงานของคุณเปลี่ยนสถานะ แม้ปิดเว็บไปแล้ว'
            : 'บน iPhone หรือ iPad ต้องเพิ่มเว็บนี้ไปยังหน้าจอโฮมก่อน จึงจะเปิดการแจ้งเตือนได้'}
        </p>
        {error && (
          <p className="alert alert-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="push-prompt-actions">
        {state === 'off' ? (
          <button type="button" className="button" disabled={busy} onClick={enable}>
            เปิดการแจ้งเตือน
          </button>
        ) : (
          <Link className="button" href="/settings">
            ดูวิธีเปิด
          </Link>
        )}
        <button type="button" className="button button-secondary" onClick={later}>
          ไว้ทีหลัง
        </button>
      </div>
    </section>
  );
}
