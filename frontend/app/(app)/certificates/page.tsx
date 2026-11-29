'use client';
import Link from 'next/link';
import { useApi } from '@/lib/hooks';
import { Badge, Button, Empty, PageHeader, Query, when } from '@/components/ui';

export default function CertificatesPage() {
  const query = useApi<any[]>('/certificates');
  return (
    <>
      <PageHeader title="Certificates" subtitle="Issued automatically when every course requirement is met" />
      <Query query={query}>{(list) => list.length === 0 ? <Empty title="No certificates yet" hint="Finish all required lessons, assessments and assignments in a course." /> : (
        <div className="grid gap-5 md:grid-cols-2">{list.map((c) => (
          <article key={c.id} className="rounded-2xl border-4 border-double border-brand-500 bg-white p-6 text-center shadow-sm">
            <p className="text-xs uppercase tracking-[0.3em] text-brand-700">Certificate of completion</p>
            <p className="mt-4 text-2xl font-bold">{c.learner_name}</p><p className="mt-1 text-sm text-slate-500">has completed</p><p className="mt-1 text-lg font-semibold">{c.course_title}</p>
            <p className="mt-4 text-xs text-slate-500">{when(c.issued_at)} · ID {c.serial}</p>
            <div className="mt-3 flex items-center justify-center gap-3"><Badge tone={c.revoked_at ? 'red' : 'green'}>{c.revoked_at ? 'Revoked' : 'Valid'}</Badge><Link className="text-sm font-semibold text-brand-700" href={`/verify/${c.serial}`}>Verification page</Link><Button variant="secondary" onClick={() => window.print()}>Print / PDF</Button></div>
          </article>))}</div>)}
      </Query>
    </>
  );
}
