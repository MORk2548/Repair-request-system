import { AuthShell } from '../../components/AuthShell';
import { LoginForm } from '../../components/LoginForm';
import { returnPath } from '../../lib/returnPath';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string | string[] }> }) {
  const { error, next } = await searchParams;
  return (
    <AuthShell>
      {error === 'link' && (
        <p className="alert alert-error" role="alert">
          ลิงก์ไม่ถูกต้องหรือหมดอายุ
        </p>
      )}
      <LoginForm next={returnPath(next)} />
    </AuthShell>
  );
}
