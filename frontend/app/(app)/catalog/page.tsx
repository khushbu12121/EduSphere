'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApi } from '@/lib/hooks';
import { Badge, Button, Empty, PageHeader, Query, money } from '@/components/ui';

const COVERS = ['from-indigo-600 to-violet-500', 'from-sky-600 to-cyan-500', 'from-emerald-600 to-teal-500', 'from-amber-600 to-orange-500'];

export default function CatalogPage() {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setTerm(search); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);
  const params = new URLSearchParams({ page: String(page), pageSize: '9', ...(term && { search: term }), ...(category && { category }), ...(level && { level }) });
  const courses = useApi(`/courses?${params}`);
  const categories: string[] = (courses.data as any)?.categories ?? [];

  return (
    <>
      <PageHeader title="Course catalog" subtitle="Find your next course" />
      <div className="mb-6 grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
        <input className="input" type="search" aria-label="Search courses" placeholder="Search courses…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input" aria-label="Category" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
          <option value="">All categories</option>{[...new Set([...categories, ...(category ? [category] : [])])].map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="input capitalize" aria-label="Level" value={level} onChange={(e) => { setLevel(e.target.value); setPage(1); }}>
          <option value="">All levels</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
        </select>
      </div>
      <Query query={courses}>{(data: any) => data.items.length === 0 ? <Empty title="No courses match your filters" hint="Try a different search term." /> : (
        <>
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{data.items.map((c: any) => (
            <li key={c.id}><Link href={`/courses/${c.id}`} className="flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              <div className={`bg-gradient-to-br p-4 text-white ${COVERS[c.id % COVERS.length]}`}><p className="text-xs font-semibold uppercase tracking-wide opacity-80">{c.category}</p><h2 className="mt-6 text-lg font-bold leading-snug">{c.title}</h2></div>
              <div className="flex flex-1 flex-col p-4"><p className="flex-1 text-sm text-slate-600">{c.description}</p>
                <p className="mt-3 text-xs text-slate-500">{c.instructor} · {c.lesson_count} lessons · {c.learner_count} learners</p>
                <div className="mt-3 flex items-center gap-2"><Badge>{c.level}</Badge><Badge tone="brand">{money(c.price_cents)}</Badge>{c.enrolled && <Badge tone="green">Enrolled</Badge>}</div></div>
            </Link></li>))}</ul>
          <div className="mt-6 flex items-center justify-center gap-3 text-sm">
            <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span>Page {page} of {Math.max(1, Math.ceil(data.total / data.pageSize))}</span>
            <Button variant="secondary" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </>
      )}</Query>
    </>
  );
}
