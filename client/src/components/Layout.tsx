import { GraduationCap, LogOut, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function Layout({
  children,
  generatorProvider,
}: {
  children: React.ReactNode;
  generatorProvider?: 'template' | 'llm';
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-md bg-indigo-700 px-3 py-2 text-sm font-medium text-white shadow"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="flex items-center gap-2.5 rounded-lg pr-2 text-slate-900 hover:text-indigo-700"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-900 text-white shadow-sm">
                <GraduationCap className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="leading-tight">
                <span className="block text-sm font-bold tracking-tight">EDMO 360</span>
                <span className="block text-[11px] font-medium text-slate-500">
                  Campaign Planner · Connected University
                </span>
              </span>
            </Link>
            {generatorProvider && (
              <span
                className="hidden sm:inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600"
                title="Text generator backend mode"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                Generator: {generatorProvider === 'llm' ? 'LLM + Fallback' : 'Offline Template'}
              </span>
            )}
          </div>

          {user && (
            <div className="flex items-center gap-3">
              <div className="hidden sm:block text-right leading-tight">
                <p className="text-sm font-medium text-slate-900">{user.name}</p>
                <p className="text-xs text-slate-500">
                  {user.role === 'marketing' ? 'Marketing' : 'Admissions Advisor'} · {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4">
        <div className="mx-auto flex max-w-7xl flex-col gap-1 px-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>EDMO 360 Prototype · Fictional institution: Connected University (example.edu data only)</p>
          <p>Simulated environment — no real ads, emails, payments, or student data are transmitted.</p>
        </div>
      </footer>
    </div>
  );
}
