'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { useAction, useApi } from '@/lib/hooks';
import { CourseForm, emptyCourse } from '@/components/CourseForm';
import { Badge, Button, Card, Empty, ErrorNote, PageHeader, Query, Table, money } from '@/components/ui';

export default function ManagePage() {
  const user = useAuth().user!;
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const query = useApi<any[]>('/manage/courses');
  const create = useAction<any, any>((body) => ['/courses', { method: 'POST', body }], (c) => router.push(`/manage/${c.id}`));
  const canCreate = user.role === 'instructor' || user.role === 'admin';
  return (
    <>
      <PageHeader title="Manage courses" subtitle="Courses you own or are assigned to" action={canCreate && <Button onClick={() => setCreating(!creating)}>{creating ? 'Cancel' : '+ New course'}</Button>} />
      {creating && <Card title="New course" className="mb-6"><ErrorNote error={create.error} /><CourseForm initial={emptyCourse} label="Create draft" busy={create.isPending} onSave={(v) => create.mutate(v)} /></Card>}
      <Query query={query}>{(list) => list.length === 0 ? <Empty title="No courses assigned to you yet" /> : (
        <Card><Table head={['Course', 'Instructor', 'Status', 'Price', 'Learners', 'Completed', '']}>{list.map((c) => (
          <tr key={c.id}><td className="font-semibold">{c.title}<p className="text-xs font-normal text-slate-500">{c.category}</p></td><td>{c.instructor}</td><td><Badge tone={c.status === 'published' ? 'green' : 'amber'}>{c.status}</Badge></td><td>{money(c.price_cents)}</td><td>{c.learners}</td><td>{c.completed}</td><td><Link href={`/manage/${c.id}`} className="font-semibold text-brand-700">Open →</Link></td></tr>))}</Table></Card>)}
      </Query>
    </>
  );
}
