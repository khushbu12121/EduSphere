'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useAction, useApi } from '@/lib/hooks';
import { CourseForm } from '@/components/CourseForm';
import { AnalyticsTab, AssessmentsTab, AssignmentsTab, ContentTab, HistoryTab, PrerequisitesCard, TeamTab } from '@/components/builder';
import { Badge, Button, Card, ErrorNote, PageHeader, Query, cx } from '@/components/ui';

const TABS = ['Content', 'Assessments', 'Assignments', 'Settings', 'Team', 'Analytics', 'History'];

export default function CourseBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const [tab, setTab] = useState('Content');
  const query = useApi(`/manage/courses/${id}`);
  const status = useAction((next: string) => [`/courses/${id}/status`, { method: 'PUT', body: { status: next } }]);
  const update = useAction((body: object) => [`/courses/${id}`, { method: 'PUT', body }]);
  return (
    <Query query={query}>{(d: any) => {
      const canAuthor = d.duties.includes('author');
      const canOwn = d.duties.includes('own');
      const c = d.course;
      return (
        <>
          <PageHeader title={c.title} subtitle={`Course builder · revision ${c.version}`} action={<div className="flex items-center gap-3"><Badge tone={c.status === 'published' ? 'green' : 'amber'}>{c.status}</Badge><Link href={`/courses/${c.id}`} className="text-sm font-semibold text-brand-700">Preview</Link>{canOwn && <Button busy={status.isPending} onClick={() => status.mutate(c.status === 'published' ? 'draft' : 'published')}>{c.status === 'published' ? 'Unpublish' : 'Publish'}</Button>}</div>} />
          <ErrorNote error={status.error} />
          <div role="tablist" aria-label="Course builder sections" className="mb-5 flex gap-1 overflow-x-auto border-b border-slate-200">
            {TABS.filter((t) => t !== 'Analytics' || d.duties.includes('grade')).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cx('whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold', tab === t ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500')}>{t}</button>)}
          </div>
          {tab === 'Content' && <ContentTab data={d} canAuthor={canAuthor} />}
          {tab === 'Assessments' && <AssessmentsTab data={d} canAuthor={canAuthor} canOwn={canOwn} />}
          {tab === 'Assignments' && <AssignmentsTab data={d} canAuthor={canAuthor} />}
          {tab === 'Settings' && <div className="space-y-4"><Card title="Course details">{canAuthor ? <><ErrorNote error={update.error} /><CourseForm key={c.version} label="Save changes" busy={update.isPending} initial={{ title: c.title, description: c.description, category: c.category, level: c.level, priceCents: c.price_cents, sequential: c.sequential }} onSave={(v) => update.mutate({ ...v, expectedVersion: c.version })} /></> : <p className="text-sm text-slate-500">Only authors can edit course details.</p>}</Card>{canOwn && <PrerequisitesCard key={c.version} data={d} />}</div>}
          {tab === 'Team' && <TeamTab data={d} canOwn={canOwn} />}
          {tab === 'Analytics' && <AnalyticsTab courseId={c.id} canOwn={canOwn} />}
          {tab === 'History' && <HistoryTab data={d} />}
        </>
      );
    }}</Query>
  );
}
