import { ShieldAlert, LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';

export function AccessDeniedPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <Layout>
      <div className="mx-auto my-12 max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
          <ShieldAlert className="h-8 w-8" aria-hidden="true" />
        </span>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-rose-700">
          HTTP 403 · Access Denied
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Campaign Planner Restricted
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          You are signed in as <strong>{user?.name || 'Admissions Advisor'}</strong> (
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{user?.email}</code>, role:{' '}
          <strong>{user?.role}</strong>). Only authorized <strong>Marketing</strong> accounts may
          view, edit, approve, or launch campaigns in EDMO 360.
        </p>
        <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          This restriction is enforced by server-side role middleware on every{' '}
          <code className="font-mono">/api/campaigns/*</code> endpoint — direct API requests also
          return HTTP 403.
        </p>
        <button
          type="button"
          onClick={handleSignOut}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-indigo-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 cursor-pointer"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out &amp; switch account
        </button>
      </div>
    </Layout>
  );
}
