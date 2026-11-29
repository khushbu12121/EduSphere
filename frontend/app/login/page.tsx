'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/lib/auth';
import { fieldErrors, loginSchema, registerSchema } from '@/lib/validation';
import { Button, ErrorNote, Field } from '@/components/ui';

const DEMO = ['learner', 'instructor', 'author', 'assessor', 'admin'];

export default function LoginPage() {
  const { user, signIn } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (user) router.replace('/dashboard'); }, [user, router]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = fieldErrors(mode === 'login' ? loginSchema : registerSchema, form);
    setErrors(invalid ?? {});
    if (invalid) return;
    setBusy(true); setFailure(null);
    try {
      await signIn(`/auth/${mode}`, mode === 'login' ? { email: form.email, password: form.password } : form);
    } catch (e) { setFailure(e); } finally { setBusy(false); }
  }
  const input = (name: keyof typeof form, type: string, auto: string) => (
    <input className="input" type={type} autoComplete={auto} value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} />
  );

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="hidden flex-col justify-between bg-gradient-to-br from-slate-950 via-brand-700 to-brand-500 p-12 text-white lg:flex">
        <p className="text-xl font-bold">EduSphere</p>
        <div><h1 className="text-4xl font-bold leading-tight">Teach with structure.<br />Learn with proof.</h1>
          <p className="mt-4 max-w-md text-brand-100">Author courses, run assessments with enforced attempt limits, grade with rubrics and issue certificates the server can verify.</p></div>
        <p className="text-sm text-brand-100">Demo environment · synthetic data only</p>
      </section>
      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-bold">{mode === 'login' ? 'Sign in' : 'Create a learner account'}</h2>
          <form onSubmit={submit} noValidate className="mt-6 space-y-4">
            {mode === 'register' && <Field label="Full name" error={errors.name}>{input('name', 'text', 'name')}</Field>}
            <Field label="Email" error={errors.email}>{input('email', 'email', 'email')}</Field>
            <Field label="Password" error={errors.password}>{input('password', 'password', mode === 'login' ? 'current-password' : 'new-password')}</Field>
            <ErrorNote error={failure} />
            <Button type="submit" busy={busy} className="w-full">{mode === 'login' ? 'Sign in' : 'Create account'}</Button>
          </form>
          <button type="button" className="mt-3 text-sm font-semibold text-brand-700" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErrors({}); setFailure(null); }}>
            {mode === 'login' ? 'New here? Create an account' : 'Have an account? Sign in'}
          </button>
          {mode === 'login' && process.env.NEXT_PUBLIC_DEMO_MODE !== 'false' && (
            <div className="mt-8 rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-sm font-semibold">Demo accounts</p><p className="mb-3 text-xs text-slate-500">Fills the form. Works only on seeded demo data.</p>
              <div className="flex flex-wrap gap-2">{DEMO.map((role) => <Button key={role} variant="secondary" className="capitalize" onClick={() => setForm({ name: '', email: `${role}@edusphere.test`, password: 'Demo@12345' })}>{role}</Button>)}</div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
