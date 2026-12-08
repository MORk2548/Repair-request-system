import { redirect } from 'next/navigation';
import { AuthShell } from '../../../components/AuthShell';
import { ConfirmLinkForm } from '../../../components/ConfirmLinkForm';
import { isConfirmType } from '../../../lib/confirmLink';

// the invite and reset emails link here (supabase/templates/invite.html, recovery.html)
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token_hash?: string | string[]; type?: string | string[] }> }) {
  const { token_hash: tokenHash, type } = await searchParams;
  if (typeof tokenHash !== 'string' || !tokenHash || !isConfirmType(type)) redirect('/login?error=link');
  return (
    <AuthShell>
      <ConfirmLinkForm tokenHash={tokenHash} type={type} />
    </AuthShell>
  );
}
