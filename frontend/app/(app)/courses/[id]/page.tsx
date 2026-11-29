'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { useAction, useApi } from '@/lib/hooks';
import { Badge, Button, Card, ErrorNote, PageHeader, Progress, Query, money, when } from '@/components/ui';

function EnrollPanel({ course }: { course: any }) {
  const [payment, setPayment] = useState<any>(null);
  const enroll = useAction(() => [`/courses/${course.id}/enroll`, { method: 'POST' }]);
  const checkout = useAction(() => [`/courses/${course.id}/checkout`, { method: 'POST' }], setPayment);
  const pay = useAction((status: 'paid' | 'failed') => ['/payments/sandbox/simulate', { method: 'POST', body: { providerRef: payment.provider_ref, status } }], () => setPayment(null));
  const needsPayment = (enroll.error as any)?.code === 'PAYMENT_REQUIRED';
  return (
    <Card title={money(course.price_cents)}>
      <Button className="w-full" busy={enroll.isPending} onClick={() => enroll.mutate()}>Enrol now</Button>
      <div className="mt-3 space-y-2"><ErrorNote error={enroll.error ?? checkout.error ?? pay.error} />
        {(needsPayment || course.price_cents > 0) && !payment && <Button variant="secondary" className="w-full" busy={checkout.isPending} onClick={() => checkout.mutate()}>Start sandbox checkout</Button>}
        {payment && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm"><p className="font-semibold">Payment sandbox — no real money</p>
            <p className="mb-2">Amount: {money(payment.amount_cents)}</p>
            <div className="flex gap-2"><Button busy={pay.isPending} onClick={() => pay.mutate('paid')}>Simulate success</Button><Button variant="danger" onClick={() => pay.mutate('failed')}>Simulate failure</Button></div></div>)}
      </div>
    </Card>
  );
}

export default function CoursePage() {
  const { id } = useParams<{ id: string }>();
  const user = useAuth().user!;
  const query = useApi(`/courses/${id}`);
  const claim = useAction(() => [`/courses/${id}/certificate`, { method: 'POST' }]);

  return (
    <Query query={query}>{(c: any) => {
      const req = c.enrollment?.requirements;
      return (
        <>
          <PageHeader title={c.title} subtitle={`${c.category} · ${c.level} · by ${c.instructor}`} action={c.staff && <Link href={`/manage/${c.id}`} className="text-sm font-semibold text-brand-700">Open course builder →</Link>} />
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <Card title="About"><p className="text-sm text-slate-600">{c.description}</p>
                {c.prerequisites.length > 0 && <div className="mt-3 text-sm"><span className="font-semibold">Prerequisites: </span>{c.prerequisites.map((p: any) => <Link key={p.id} href={`/courses/${p.id}`} className="mr-2 underline">{p.title} {p.met ? '✓' : '(not completed)'}</Link>)}</div>}</Card>
              <Card title="Curriculum">
                {c.topics.map((t: any, i: number) => (
                  <div key={t.id} className="mb-4"><h3 className="mb-2 text-sm font-bold text-slate-500">Topic {i + 1} · {t.title}</h3>
                    <ol className="space-y-1">{t.lessons.map((l: any) => {
                      const canOpen = c.staff || (c.enrollment && !l.locked);
                      const row = <><span aria-hidden>{l.completed ? '✅' : canOpen ? '▶️' : '🔒'}</span><span className="flex-1">{l.title}{!canOpen && <span className="sr-only"> (locked)</span>}</span><span className="text-xs text-slate-400">{l.type} · {l.duration_min} min</span></>;
                      return <li key={l.id}>{canOpen ? <Link href={`/lessons/${l.id}`} className="flex items-center gap-3 rounded-lg border border-slate-100 p-3 text-sm hover:border-brand-500">{row}</Link> : <div className="flex items-center gap-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-400">{row}</div>}</li>;
                    })}</ol></div>))}
              </Card>
              <Card title="Assessments and assignments">
                <ul className="divide-y divide-slate-100 text-sm">
                  {c.assessments.map((a: any) => <li key={`q${a.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3"><div><p className="font-semibold">📝 {a.title}</p><p className="text-xs text-slate-500">Pass {a.pass_percent}% · {a.attempts_used}/{a.max_attempts} attempts used{a.best_percent !== null && ` · best ${a.best_percent}%`}{a.due_at && ` · due ${when(a.due_at)}`}</p></div>{(c.enrollment || c.staff) && <Link className="font-semibold text-brand-700" href={`/assessments/${a.id}`}>Open →</Link>}</li>)}
                  {c.assignments.map((a: any) => <li key={`a${a.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3"><div><p className="font-semibold">📎 {a.title}</p><p className="text-xs text-slate-500">{a.due_at ? `Due ${when(a.due_at)}` : 'No deadline'}</p></div><div className="flex items-center gap-3">{a.my_status && <Badge tone={a.my_status === 'graded' ? 'green' : 'amber'}>{a.my_status}</Badge>}{(c.enrollment || c.staff) && <Link className="font-semibold text-brand-700" href={`/assignments/${a.id}`}>Open →</Link>}</div></li>)}
                  {c.assessments.length + c.assignments.length === 0 && <li className="text-slate-500">No assessed work in this course.</li>}
                </ul>
              </Card>
            </div>
            <div className="space-y-6">
              {c.enrollment ? (
                <Card title="Your progress">
                  <Progress value={c.enrollment.progress} label="Course progress" />
                  <ul className="mt-4 space-y-2 text-sm">{([['Required lessons', req.lessons], ['Required assessments passed', req.assessments], ['Required assignments passed', req.assignments]] as const).map(([label, v]: any) => <li key={label} className="flex justify-between"><span>{v.done >= v.total ? '✓' : '○'} {label}</span><span className="font-semibold">{v.done}/{v.total}</span></li>)}</ul>
                  <div className="mt-4 space-y-2">
                    {c.enrollment.status === 'completed' ? <Link href="/certificates" className="block rounded-lg bg-emerald-50 p-3 text-center text-sm font-semibold text-emerald-800">Course completed — view certificate</Link>
                      : <Button variant="secondary" className="w-full" busy={claim.isPending} onClick={() => claim.mutate()}>Claim certificate</Button>}
                    <ErrorNote error={claim.error} />
                  </div>
                </Card>
              ) : user.role === 'learner' ? <EnrollPanel course={c} /> : <Card title="Enrolment"><p className="text-sm text-slate-500">Only learner accounts can enrol.</p></Card>}
            </div>
          </div>
        </>
      );
    }}</Query>
  );
}
