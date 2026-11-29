'use client';
import { useState, type FormEvent } from 'react';
import { useAction, useApi } from '@/lib/hooks';
import { Badge, Button, Card, Empty, ErrorNote, Field, PageHeader, Query, when } from '@/components/ui';

function GradeForm({ item }: { item: any }) {
  const [scores, setScores] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState(item.feedback ?? '');
  const [message, setMessage] = useState('');
  const grade = useAction((action: 'grade' | 'return') => [`/submissions/${item.id}/grade`, { method: 'PUT', body: {
    action, feedback, expectedVersion: item.grade_version, scores: item.rubric.map((r: any) => ({ criterionId: r.id, points: Number(scores[r.id]) })) } }]);
  function send(action: 'grade' | 'return') {
    const missing = item.rubric.some((r: any) => scores[r.id] === undefined || scores[r.id] === '' || !Number.isInteger(Number(scores[r.id])) || Number(scores[r.id]) < 0 || Number(scores[r.id]) > r.max_points);
    if (missing || !feedback.trim()) return setMessage('Give a whole-number score within range for every criterion, plus feedback.');
    setMessage(''); grade.mutate(action);
  }
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); send('grade'); }} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
      <div className="grid gap-3 sm:grid-cols-3">{item.rubric.map((r: any) => <Field key={r.id} label={`${r.label} (0–${r.max_points})`}><input className="input" type="number" min={0} max={r.max_points} value={scores[r.id] ?? ''} onChange={(e) => setScores({ ...scores, [r.id]: e.target.value })} /></Field>)}</div>
      <Field label="Feedback"><textarea className="input" value={feedback} onChange={(e) => setFeedback(e.target.value)} /></Field>
      {message && <p role="alert" className="text-sm text-rose-700">{message}</p>}
      <ErrorNote error={grade.error} />
      <div className="flex gap-2"><Button type="submit" busy={grade.isPending}>Save grade</Button><Button variant="secondary" onClick={() => send('return')}>Request resubmission</Button></div>
    </form>
  );
}

export default function GradingPage() {
  const [status, setStatus] = useState('submitted');
  const query = useApi<any[]>(`/grading/submissions?status=${status}`);
  return (
    <>
      <PageHeader title="Grading" subtitle="Score against the rubric and give feedback" action={<select aria-label="Filter by status" className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="submitted">Awaiting grading</option><option value="graded">Graded (regrade)</option><option value="returned">Returned</option></select>} />
      <Query query={query}>{(list) => list.length === 0 ? <Empty title="Nothing in this queue" /> : <div className="space-y-4">{list.map((s) => (
        <Card key={s.id} title={`${s.learner} · ${s.assignment}`} action={<div className="flex gap-2">{s.is_late && <Badge tone="red">Late</Badge>}<Badge>Revision {s.revision}</Badge></div>}>
          <p className="text-xs text-slate-500">{s.course} · {when(s.submitted_at)}{s.score !== null && ` · current score ${s.score}/${s.max_score}`}</p>
          <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{s.body}</p>
          {s.file_url && <a href={s.file_url} className="mt-2 inline-block text-sm font-semibold text-brand-700">Download attachment</a>}
          {status !== 'returned' && <GradeForm key={`${s.id}-${s.grade_version}`} item={s} />}
        </Card>))}</div>}</Query>
    </>
  );
}
