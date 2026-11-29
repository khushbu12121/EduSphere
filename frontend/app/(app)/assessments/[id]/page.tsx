'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { useAction, useApi } from '@/lib/hooks';
import { QuizRunner, type Attempt } from '@/components/QuizRunner';
import { Badge, Button, Card, Empty, ErrorNote, PageHeader, Query, Table, when } from '@/components/ui';

export default function AssessmentPage() {
  const { id } = useParams<{ id: string }>();
  const isLearner = useAuth().user!.role === 'learner';
  const overview = useApi(`/assessments/${id}`);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [outcome, setOutcome] = useState<any>(null);
  const start = useAction<void, Attempt>(() => [`/assessments/${id}/attempts`, { method: 'POST' }], (a) => { setOutcome(null); setAttempt(a); });
  const submit = useAction((answers: Record<string, string[]>) => [`/attempts/${attempt!.id}/submit`, { method: 'POST', body: { answers } }], (r) => { setAttempt(null); setOutcome(r); });

  return (
    <Query query={overview}>{(a: any) => (
      <>
        <PageHeader title={a.title} subtitle={a.course_title} action={<Link href={`/courses/${a.course_id}`} className="text-sm font-semibold text-brand-700">← Course overview</Link>} />
        <div className="space-y-4">
          <ErrorNote error={start.error ?? submit.error} />
          {outcome && <div role="status" className={`rounded-2xl border p-6 text-center ${outcome.passed ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
            <p className="text-4xl font-bold">{outcome.percent}%</p><p className="mt-1 font-semibold">{outcome.passed ? 'Passed' : 'Not passed'} · {outcome.score}/{outcome.max_score} points</p></div>}
          {attempt ? (
            <>
              <QuizRunner key={attempt.id} attempt={attempt} busy={submit.isPending} onSubmit={(answers) => submit.mutate(answers)} />
              {(submit.error as any)?.code === 'ATTEMPT_EXPIRED' && <Button variant="secondary" onClick={() => { setAttempt(null); submit.reset(); }}>Back to overview</Button>}
            </>
          ) : (
            <>
              <Card title="Rules">
                <ul className="grid gap-2 text-sm sm:grid-cols-2"><li>Pass mark: <b>{a.pass_percent}%</b></li><li>Attempts: <b>{a.attempts.length}/{a.max_attempts} used</b></li><li>Time limit: <b>{a.time_limit_min ? `${a.time_limit_min} minutes` : 'None'}</b></li><li>Due: <b>{when(a.due_at)}</b></li></ul>
                {isLearner && <div className="mt-4">{a.blocker && <p className="mb-2 text-sm font-medium text-amber-800">🔒 {a.blocker.message}</p>}
                  <Button disabled={!a.canStart} busy={start.isPending} onClick={() => start.mutate()}>{a.attempts.some((x: any) => x.status === 'in_progress') ? 'Resume attempt' : 'Start attempt'}</Button></div>}
              </Card>
              <Card title="Attempt history">
                {a.attempts.length === 0 ? <Empty title="No attempts yet" /> : <Table head={['#', 'Status', 'Score', 'Result', 'Submitted']}>{a.attempts.map((x: any) => (
                  <tr key={x.id}><td>{x.attempt_no}</td><td><Badge>{x.status.replace('_', ' ')}</Badge></td><td>{x.percent === null ? '—' : `${x.percent}%`}</td><td>{x.passed === null ? '—' : <Badge tone={x.passed ? 'green' : 'red'}>{x.passed ? 'Passed' : 'Failed'}</Badge>}</td><td>{when(x.submitted_at)}</td></tr>))}</Table>}
              </Card>
            </>
          )}
        </div>
      </>
    )}</Query>
  );
}
