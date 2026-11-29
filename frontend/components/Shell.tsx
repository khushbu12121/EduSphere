'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import type { User } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { cx, Loading } from './ui';

type Role = User['role'];
export const NAV: { href: string; label: string; icon: string; roles: Role[] }[] = [
  { href: '/dashboard', label: 'Dashboard', icon: '▦', roles: ['learner', 'instructor', 'author', 'assessor', 'admin'] },
  { href: '/catalog', label: 'Course catalog', icon: '▤', roles: ['learner', 'instructor', 'author', 'assessor', 'admin'] },
  { href: '/manage', label: 'Manage courses', icon: '✎', roles: ['instructor', 'author', 'assessor', 'admin'] },
  { href: '/grading', label: 'Grading', icon: '✓', roles: ['instructor', 'assessor', 'admin'] },
  { href: '/certificates', label: 'Certificates', icon: '★', roles: ['learner'] },
  { href: '/notifications', label: 'Notifications', icon: '◉', roles: ['learner', 'instructor', 'author', 'assessor', 'admin'] },
  { href: '/admin', label: 'Administration', icon: '⚙', roles: ['admin'] },
];

export function Shell({ children }: { children: ReactNode }) {
  const { user, ready, signOut } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const notifications = useApi<{ unread: number }>('/notifications', Boolean(user));

  useEffect(() => { if (ready && !user) router.replace('/login'); }, [ready, user, router]);
  useEffect(() => setOpen(false), [path]);
  if (!user) return <div className="mx-auto max-w-3xl p-8"><Loading /></div>;

  return (
    <div className="min-h-screen lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-2">Skip to content</a>
      <div className="flex items-center justify-between border-b border-slate-200 bg-white p-4 lg:hidden">
        <span className="font-bold text-brand-700">EduSphere</span>
        <button type="button" aria-expanded={open} aria-controls="sidebar" onClick={() => setOpen(!open)} className="rounded-lg border border-slate-300 px-3 py-1 text-sm">Menu</button>
      </div>
      <aside id="sidebar" className={cx('shrink-0 flex-col bg-slate-950 p-4 text-slate-300 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64', open ? 'flex' : 'hidden')}>
        <div className="mb-6 hidden items-center gap-2 px-2 lg:flex"><span aria-hidden className="grid h-9 w-9 place-items-center rounded-xl bg-brand-600 font-bold text-white">E</span><span className="text-lg font-bold text-white">EduSphere</span></div>
        <nav aria-label="Main" className="flex-1 space-y-1">
          {NAV.filter((n) => n.roles.includes(user.role)).map((n) => (
            <Link key={n.href} href={n.href} aria-current={path.startsWith(n.href) ? 'page' : undefined}
              className={cx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium', path.startsWith(n.href) ? 'bg-brand-600 text-white' : 'hover:bg-slate-800')}>
              <span aria-hidden className="w-4 text-center">{n.icon}</span>{n.label}
              {n.href === '/notifications' && !!notifications.data?.unread && <span className="ml-auto rounded-full bg-rose-500 px-2 text-xs text-white">{notifications.data.unread}</span>}
            </Link>
          ))}
        </nav>
        <div className="mt-4 border-t border-slate-800 pt-4">
          <p className="truncate text-sm font-semibold text-white">{user.name}</p><p className="text-xs capitalize text-slate-400">{user.role}</p>
          <button type="button" onClick={() => signOut()} className="mt-3 w-full rounded-lg border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800">Sign out</button>
        </div>
      </aside>
      <main id="main" className="min-w-0 flex-1 p-4 sm:p-8"><div className="mx-auto max-w-6xl">{children}</div></main>
    </div>
  );
}
