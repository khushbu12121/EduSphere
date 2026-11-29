'use client';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { ApiError } from '@/lib/api';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export function Button({ variant = 'primary', busy, className, children, disabled, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger'; busy?: boolean }) {
  const styles = { primary: 'bg-brand-600 text-white hover:bg-brand-700', secondary: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50', danger: 'border border-rose-200 bg-white text-rose-700 hover:bg-rose-50' };
  return <button type="button" {...props} disabled={disabled || busy} className={cx('rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50', styles[variant], className)}>{busy ? 'Working…' : children}</button>;
}

export const Card = ({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx('rounded-2xl border border-slate-200 bg-white p-5 shadow-sm', className)}>
    {(title || action) && <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{title}</h2>{action}</div>}
    {children}
  </section>
);

export const PageHeader = ({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) => (
  <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-2xl font-bold tracking-tight">{title}</h1>{subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}</div>
    {action}
  </header>
);

export const Stat = ({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-3xl font-bold">{value}</p>{hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
  </div>
);

const tones = { gray: 'bg-slate-100 text-slate-700', green: 'bg-emerald-50 text-emerald-700', amber: 'bg-amber-50 text-amber-800', red: 'bg-rose-50 text-rose-700', brand: 'bg-brand-50 text-brand-700' };
export const Badge = ({ tone = 'gray', children }: { tone?: keyof typeof tones; children: ReactNode }) => (
  <span className={cx('inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize', tones[tone])}>{children}</span>
);

export function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="flex items-center gap-3">
      <div role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className={cx('h-full rounded-full', pct === 100 ? 'bg-emerald-500' : 'bg-brand-600')} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-10 text-right text-xs font-semibold text-slate-600">{pct}%</span>
    </div>
  );
}

export const Loading = () => (
  <div role="status" aria-label="Loading" className="animate-pulse space-y-3"><div className="h-6 w-1/3 rounded bg-slate-200" /><div className="h-28 rounded-2xl bg-slate-200" /><div className="h-28 rounded-2xl bg-slate-200" /></div>
);

export const Empty = ({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) => (
  <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center"><p className="font-semibold">{title}</p>{hint && <p className="mt-1 text-sm text-slate-500">{hint}</p>}{action && <div className="mt-3">{action}</div>}</div>
);

export function ErrorNote({ error, retry }: { error: unknown; retry?: () => void }) {
  if (!error) return null;
  const e = error as ApiError;
  return (
    <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
      <p className="font-medium">{e.message}</p>
      {e.details?.map((d) => <p key={d.field + d.message}>{d.field}: {d.message}</p>)}
      {retry && <button type="button" onClick={retry} className="mt-1 font-semibold underline">Try again</button>}
    </div>
  );
}

/** Standard loading and error handling for a query. */
export function Query<T>({ query, children }: { query: { data?: T; error: unknown; isPending: boolean; refetch(): unknown }; children: (data: T) => ReactNode }) {
  if (query.isPending) return <Loading />;
  if (query.error || query.data === undefined) return <ErrorNote error={query.error} retry={() => query.refetch()} />;
  return <>{children(query.data)}</>;
}

export const Field = ({ label, error, children }: { label: string; error?: string; children: ReactNode }) => (
  <label className="block text-sm"><span className="mb-1 block font-medium text-slate-700">{label}</span>{children}{error && <span role="alert" className="mt-1 block text-xs text-rose-700">{error}</span>}</label>
);

export const Table = ({ head, children }: { head: string[]; children: ReactNode }) => (
  <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">{head.map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 [&_td]:px-3 [&_td]:py-3">{children}</tbody></table></div>
);

export const when = (value: string | null | undefined) => (value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const money = (cents: number) => (cents === 0 ? 'Free' : `₹${(cents / 100).toLocaleString('en-IN')}`);
