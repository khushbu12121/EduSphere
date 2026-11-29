'use client';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { download } from '@/lib/api';
import { Badge, Button, Card, Empty, PageHeader, Progress, Query, Stat, Table, when } from '@/components/ui';

function LearnerDashboard() {
  const dashboard = useApi('/dashboard');
  const enrollments = useApi<any[]>('/enrollments');
  return (
    <Query query={dashboard}>{(d: any) => (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Enrolled courses" value={d.stats.enrolled} /><Stat label="Completed" value={d.stats.completed} />
          <Stat label="Certificates" value={d.stats.certificates} /><Stat label="Average score" value={d.stats.average_score === null ? '—' : `${d.stats.average_score}%`} hint="Across assessment attempts" />
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Continue learning" className="lg:col-span-2">
            <Query query={enrollments}>{(list) => list.length === 0
              ? <Empty title="No courses yet" action={<Link href="/catalog" className="font-semibold text-brand-700">Browse the catalog →</Link>} />
              : <ul className="space-y-4">{list.map((e) => (
                <li key={e.course_id} className="rounded-xl border border-slate-100 p-4">
                  <div className="mb-2 flex items-center justify-between gap-2"><Link href={`/courses/${e.course_id}`} className="font-semibold hover:text-brand-700">{e.title}</Link><Badge tone={e.status === 'completed' ? 'green' : 'brand'}>{e.status}</Badge></div>
                  <Progress value={e.progress} label={`${e.title} progress`} />
                </li>))}</ul>}
            </Query>
          </Card>
          <Card title="Upcoming deadlines" action={<Button variant="secondary" onClick={() => download('/calendar.ics', 'edusphere-deadlines.ics')}>Export .ics</Button>}>
            {d.deadlines.length === 0 ? <Empty title="Nothing due" /> : <ul className="space-y-3">{d.deadlines.map((x: any) => <li key={x.link}><Link href={x.link} className="text-sm font-semibold hover:text-brand-700">{x.title}</Link><p className="text-xs text-slate-500">{when(x.due_at)}</p></li>)}</ul>}
          </Card>
        </div>
      </div>
    )}</Query>
  );
}

function StaffDashboard({ role }: { role: string }) {
  const dashboard = useApi('/dashboard');
  return (
    <Query query={dashboard}>{(d: any) => (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label={role === 'admin' ? 'All courses' : 'My courses'} value={d.stats.courses} /><Stat label="Enrolments" value={d.stats.enrollments} />
          <Stat label="Completions" value={d.stats.completions} hint={d.stats.enrollments ? `${Math.round((d.stats.completions / d.stats.enrollments) * 100)}% completion rate` : undefined} />
          <Stat label="Awaiting grading" value={d.stats.pending_grading} />
        </div>
        <Card title="Course engagement" action={<Link href="/manage" className="text-sm font-semibold text-brand-700">Manage courses →</Link>}>
          {d.courses.length === 0 ? <Empty title="No courses assigned yet" /> : (
            <Table head={['Course', 'Status', 'Learners', 'Completion']}>{d.courses.map((c: any) => (
              <tr key={c.id}><td><Link className="font-semibold hover:text-brand-700" href={`/manage/${c.id}`}>{c.title}</Link></td><td><Badge tone={c.status === 'published' ? 'green' : 'amber'}>{c.status}</Badge></td><td>{c.learners}</td><td className="min-w-40"><Progress label={`${c.title} completion`} value={c.learners ? Math.round((c.completed / c.learners) * 100) : 0} /></td></tr>
            ))}</Table>)}
        </Card>
        {d.roles && (
          <Card title="Users by role"><ul className="space-y-3">{d.roles.map((r: any) => {
            const max = Math.max(...d.roles.map((x: any) => x.count));
            return <li key={r.role} className="flex items-center gap-3 text-sm"><span className="w-24 capitalize">{r.role}</span><span className="h-3 rounded-r bg-brand-600" style={{ width: `${(r.count / max) * 60}%` }} /><span className="font-semibold">{r.count}</span></li>;
          })}</ul></Card>)}
      </div>
    )}</Query>
  );
}

export default function DashboardPage() {
  const user = useAuth().user!;
  return (
    <>
      <PageHeader title={`Welcome, ${user.name.split(' ')[0]}`} subtitle={`Your ${user.role} dashboard`} />
      {user.role === 'learner' ? <LearnerDashboard /> : <StaffDashboard role={user.role} />}
    </>
  );
}
