import { AuthShell } from '../../components/AuthShell';
import { SetPasswordForm } from '../../components/SetPasswordForm';
import { getSession } from '../../lib/session';

export default async function SetPasswordPage() {
  const { profile } = await getSession();
  return (
    <AuthShell>
      <SetPasswordForm needsProfile={profile !== null && profile.username === null} />
    </AuthShell>
  );
}
