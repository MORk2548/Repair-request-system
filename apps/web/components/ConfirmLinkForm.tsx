'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { ConfirmType } from '../lib/confirmLink';
import { createBrowserDb } from '../lib/supabase-browser';

// a token is used only when the user clicks, because mail scanners such as Outlook Safe Links open links before the user does
export function ConfirmLinkForm({ tokenHash, type }: { tokenHash: string; type: ConfirmType }) {
  const router = useRouter();
  const [sending, setSending] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSending(true);
    const { error } = await createBrowserDb().auth.verifyOtp({ token_hash: tokenHash, type });
    router.replace(error ? '/login?error=link' : '/set-password');
  }

  return (
    <form onSubmit={submit}>
      <h1>{type === 'invite' ? 'ยืนยันคำเชิญ' : 'ตั้งรหัสผ่านใหม่'}</h1>
      <p>กดปุ่มด้านล่างเพื่อไปตั้งรหัสผ่าน</p>
      <button type="submit" className="button button-block" disabled={sending}>
        ดำเนินการต่อ
      </button>
    </form>
  );
}
