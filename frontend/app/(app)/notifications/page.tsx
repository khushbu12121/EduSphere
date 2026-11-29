'use client';
import Link from 'next/link';
import { useAction, useApi } from '@/lib/hooks';
import { Button, Card, Empty, ErrorNote, PageHeader, Query, cx, when } from '@/components/ui';

export default function NotificationsPage() {
  const query = useApi('/notifications');
  const read = useAction((id: number) => [`/notifications/${id}/read`, { method: 'POST' }]);
  return (
    <>
      <PageHeader title="Notifications" subtitle="In-app messages. Matching emails go to the sandbox outbox." />
      <ErrorNote error={read.error} />
      <Query query={query}>{(d: any) => d.items.length === 0 ? <Empty title="You are all caught up" /> : (
        <Card><ul className="divide-y divide-slate-100">{d.items.map((n: any) => (
          <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className={cx(n.read_at && 'opacity-60')}><p className="text-sm font-semibold">{!n.read_at && <span aria-label="Unread" className="mr-2 inline-block h-2 w-2 rounded-full bg-brand-600" />}{n.title}</p><p className="text-sm text-slate-600">{n.body}</p><p className="text-xs text-slate-400">{when(n.created_at)}</p></div>
            <div className="flex items-center gap-3">{n.link && <Link href={n.link} className="text-sm font-semibold text-brand-700">View</Link>}{!n.read_at && <Button variant="secondary" onClick={() => read.mutate(n.id)}>Mark read</Button>}</div>
          </li>))}</ul></Card>)}
      </Query>
    </>
  );
}
