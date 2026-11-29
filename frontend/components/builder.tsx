'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { api, toBase64 } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { QuestionEditor, blankQuestion, type Question } from './QuestionEditor';
import { Badge, Button, Card, Empty, ErrorNote, Field, Query, Stat, Table, when } from './ui';

const toIso = (local: string) => (local ? new Date(local).toISOString() : null);

function AddLesson({ topicId }: { topicId: number }) {
  const blank = { title: '', type: 'article', content: '', durationMin: 5, isRequired: true };
  const [v, setV] = useState(blank);
  const [file, setFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<unknown>(null);
  const add = useAction((body: object) => [`/topics/${topicId}/lessons`, { method: 'POST', body }], () => { setV(blank); setFile(null); });
  async function submit(e: FormEvent) {
    e.preventDefault(); setUploadError(null);
    try {
      let fileId: number | null = null;
      if (v.type === 'file' && file) fileId = (await api('/files', { method: 'POST', body: { name: file.name, mime: file.type, base64: await toBase64(file) } })).id;
      add.mutate({ ...v, fileId, videoRef: v.type === 'video' ? `mock-${Date.now()}` : null });
    } catch (error) { setUploadError(error); }
  }
  return (
    <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add lesson</summary>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-3">
        <Field label="Lesson title"><input className="input" required value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
        <Field label="Type"><select className="input" value={v.type} onChange={(e) => setV({ ...v, type: e.target.value })}><option value="article">Article</option><option value="video">Video (mock provider)</option><option value="file">File</option></select></Field>
        <Field label="Minutes"><input className="input" type="number" min={1} value={v.durationMin} onChange={(e) => setV({ ...v, durationMin: Number(e.target.value) })} /></Field>
        <div className="sm:col-span-3"><Field label="Notes"><textarea className="input" value={v.content} onChange={(e) => setV({ ...v, content: e.target.value })} /></Field></div>
        {v.type === 'file' && <input type="file" aria-label="Lesson file" accept=".pdf,.txt,.png,.jpg,.jpeg,.zip" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.isRequired} onChange={(e) => setV({ ...v, isRequired: e.target.checked })} />Required</label>
        <div className="sm:col-span-3"><ErrorNote error={uploadError ?? add.error} /><Button type="submit" busy={add.isPending}>Add lesson</Button></div>
      </form>
    </details>
  );
}

function EditLesson({ lesson, close }: { lesson: any; close: () => void }) {
  const [v, setV] = useState({ title: lesson.title, content: lesson.content, durationMin: lesson.duration_min, isRequired: lesson.is_required });
  const save = useAction(() => [`/lessons/${lesson.id}`, { method: 'PUT', body: v }], close);
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="mt-2 grid w-full gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
      <Field label="Edit title"><input className="input" required value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
      <Field label="Duration (minutes)"><input className="input" type="number" min={1} value={v.durationMin} onChange={(e) => setV({ ...v, durationMin: Number(e.target.value) })} /></Field>
      <div className="sm:col-span-2"><Field label="Edit notes"><textarea className="input min-h-24" value={v.content} onChange={(e) => setV({ ...v, content: e.target.value })} /></Field></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.isRequired} onChange={(e) => setV({ ...v, isRequired: e.target.checked })} />Required for completion</label>
      <div className="sm:col-span-2"><ErrorNote error={save.error} /><div className="flex gap-2"><Button type="submit" busy={save.isPending}>Save lesson</Button><Button variant="secondary" onClick={close}>Cancel</Button></div></div>
    </form>
  );
}

export function PrerequisitesCard({ data }: { data: any }) {
  const [selected, setSelected] = useState<number[]>(data.prerequisiteIds);
  const save = useAction(() => [`/courses/${data.course.id}/prerequisites`, { method: 'PUT', body: { prerequisiteIds: selected } }]);
  return (
    <Card title="Prerequisite courses">
      <p className="mb-3 text-sm text-slate-500">Learners must complete these before they can enrol.</p>
      {data.courseOptions.length === 0 ? <Empty title="No other published courses" /> : data.courseOptions.map((c: any) => (
        <label key={c.id} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={selected.includes(c.id)} onChange={() => setSelected(selected.includes(c.id) ? selected.filter((i) => i !== c.id) : [...selected, c.id])} />{c.title}</label>))}
      <div className="mt-3 space-y-2"><ErrorNote error={save.error} /><Button busy={save.isPending} onClick={() => save.mutate()}>Save prerequisites</Button></div>
    </Card>
  );
}

export function ContentTab({ data, canAuthor }: { data: any; canAuthor: boolean }) {
  const [title, setTitle] = useState('');
  const addTopic = useAction(() => [`/courses/${data.course.id}/topics`, { method: 'POST', body: { title } }], () => setTitle(''));
  const remove = useAction((id: number) => [`/lessons/${id}`, { method: 'DELETE' }]);
  const [editing, setEditing] = useState<number | null>(null);
  return (
    <div className="space-y-4">
      <ErrorNote error={remove.error} />
      {data.topics.length === 0 && <Empty title="No topics yet" hint="Add a topic, then add lessons to it." />}
      {data.topics.map((t: any) => (
        <Card key={t.id} title={`${t.position}. ${t.title}`}>
          <ul className="divide-y divide-slate-100 text-sm">{t.lessons.map((l: any) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><Link href={`/lessons/${l.id}`} className="hover:text-brand-700">{l.title}</Link><span className="flex items-center gap-2"><Badge>{l.type}</Badge>{!l.is_required && <Badge>Optional</Badge>}{canAuthor && <Button variant="secondary" className="!px-2 !py-1" onClick={() => setEditing(l.id)}>Edit</Button>}{canAuthor && <Button variant="danger" className="!px-2 !py-1" onClick={() => window.confirm(`Delete "${l.title}"?`) && remove.mutate(l.id)}>Delete</Button>}</span>{editing === l.id && <EditLesson lesson={l} close={() => setEditing(null)} />}</li>))}</ul>
          {canAuthor && <AddLesson topicId={t.id} />}
        </Card>))}
      {canAuthor && <Card title="Add topic"><form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (title.trim()) addTopic.mutate(); }}><input aria-label="Topic title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Topic title" /><Button type="submit" busy={addTopic.isPending}>Add</Button></form><ErrorNote error={addTopic.error} /></Card>}
    </div>
  );
}

function VersionEditor({ id, canOwn, close }: { id: number; canOwn: boolean; close: () => void }) {
  const query = useApi(`/assessments/${id}/edit`);
  const [draft, setDraft] = useState<Question[] | null>(null);
  const [reason, setReason] = useState('');
  const [report, setReport] = useState('');
  const publish = useAction((questions: Question[]) => [`/assessments/${id}/versions`, { method: 'POST', body: { questions } }], (v: any) => { setDraft(null); setReport(`Version ${v.version} published. Existing scores are unchanged until you re-evaluate.`); });
  const reevaluate = useAction(() => [`/assessments/${id}/reevaluate`, { method: 'POST', body: { reason } }], (r: any) => setReport(`Re-evaluated ${r.examined} attempts; ${r.changed} changed.`));
  return (
    <Card title="Edit questions (publishes a new version)" action={<Button variant="secondary" onClick={close}>Close</Button>}>
      <Query query={query}>{(a: any) => {
        const questions = draft ?? a.questions;
        return (<div className="space-y-3">
          <QuestionEditor questions={questions} onChange={setDraft} lockKeys />
          <ErrorNote error={publish.error ?? reevaluate.error} />
          {report && <p role="status" className="text-sm font-semibold text-emerald-700">{report}</p>}
          <Button busy={publish.isPending} disabled={!draft} onClick={() => publish.mutate(questions)}>Publish new version</Button>
          {canOwn && <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3"><input aria-label="Reason for re-evaluation" className="input !w-80" placeholder="Reason for re-evaluation (required)" value={reason} onChange={(e) => setReason(e.target.value)} /><Button variant="secondary" disabled={reason.trim().length < 5} busy={reevaluate.isPending} onClick={() => reevaluate.mutate()}>Re-evaluate past attempts</Button></div>}
        </div>);
      }}</Query>
    </Card>
  );
}

export function AssessmentsTab({ data, canAuthor, canOwn }: { data: any; canAuthor: boolean; canOwn: boolean }) {
  const blank = { title: '', topicId: '', maxAttempts: 3, passPercent: 60, timeLimitMin: 15, dueAt: '', isRequired: true };
  const [v, setV] = useState(blank);
  const [questions, setQuestions] = useState<Question[]>([blankQuestion(1)]);
  const [editing, setEditing] = useState<number | null>(null);
  const create = useAction(() => [`/courses/${data.course.id}/assessments`, { method: 'POST', body: { ...v, topicId: v.topicId ? Number(v.topicId) : null, timeLimitMin: v.timeLimitMin || null, dueAt: toIso(v.dueAt), questions } }], () => { setV(blank); setQuestions([blankQuestion(1)]); });
  const num = (label: string, key: 'maxAttempts' | 'passPercent' | 'timeLimitMin') => <Field label={label}><input className="input" type="number" min={0} value={v[key]} onChange={(e) => setV({ ...v, [key]: Number(e.target.value) })} /></Field>;
  return (
    <div className="space-y-4">
      <Card title="Assessments">{data.assessments.length === 0 ? <Empty title="No assessments yet" /> : <Table head={['Title', 'Version', 'Attempts', 'Pass', '']}>{data.assessments.map((a: any) => <tr key={a.id}><td className="font-semibold">{a.title}</td><td>v{a.version}</td><td>{a.max_attempts}</td><td>{a.pass_percent}%</td><td>{canAuthor && <Button variant="secondary" onClick={() => setEditing(a.id)}>Edit questions</Button>}</td></tr>)}</Table>}</Card>
      {editing && <VersionEditor key={editing} id={editing} canOwn={canOwn} close={() => setEditing(null)} />}
      {canAuthor && <Card title="New assessment">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Title"><input className="input" required value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
            <Field label="Unlock after topic"><select className="input" value={v.topicId} onChange={(e) => setV({ ...v, topicId: e.target.value })}><option value="">No prerequisite</option>{data.topics.map((t: any) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></Field>
            <Field label="Due date"><input className="input" type="datetime-local" value={v.dueAt} onChange={(e) => setV({ ...v, dueAt: e.target.value })} /></Field>
            {num('Attempt limit', 'maxAttempts')}{num('Pass %', 'passPercent')}{num('Time limit (min, 0 = none)', 'timeLimitMin')}
          </div>
          <QuestionEditor questions={questions} onChange={setQuestions} />
          <ErrorNote error={create.error} /><Button type="submit" busy={create.isPending}>Create assessment</Button>
        </form>
      </Card>}
    </div>
  );
}

export function AssignmentsTab({ data, canAuthor }: { data: any; canAuthor: boolean }) {
  const blank = { title: '', instructions: '', dueAt: '', allowLate: false, passPercent: 50, isRequired: true };
  const [v, setV] = useState(blank);
  const [rubric, setRubric] = useState('Quality: 10\nExplanation: 5');
  const parsed = rubric.split('\n').filter((l) => l.trim()).map((line) => { const at = line.lastIndexOf(':'); return { label: line.slice(0, at).trim(), maxPoints: Number(line.slice(at + 1)) }; });
  const create = useAction(() => [`/courses/${data.course.id}/assignments`, { method: 'POST', body: { ...v, dueAt: toIso(v.dueAt), rubric: parsed } }], () => setV(blank));
  return (
    <div className="space-y-4">
      <Card title="Assignments">{data.assignments.length === 0 ? <Empty title="No assignments yet" /> : <ul className="divide-y divide-slate-100 text-sm">{data.assignments.map((a: any) => <li key={a.id} className="flex justify-between py-2"><Link href={`/assignments/${a.id}`} className="font-semibold hover:text-brand-700">{a.title}</Link><span>Pass {a.pass_percent}%</span></li>)}</ul>}</Card>
      {canAuthor && <Card title="New assignment"><form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <Field label="Title"><input className="input" required value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
        <Field label="Due date"><input className="input" type="datetime-local" value={v.dueAt} onChange={(e) => setV({ ...v, dueAt: e.target.value })} /></Field>
        <Field label="Instructions"><textarea className="input min-h-24" required value={v.instructions} onChange={(e) => setV({ ...v, instructions: e.target.value })} /></Field>
        <Field label="Rubric (one per line, “Criterion: points”)"><textarea className="input min-h-24" value={rubric} onChange={(e) => setRubric(e.target.value)} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.allowLate} onChange={(e) => setV({ ...v, allowLate: e.target.checked })} />Accept late work (flagged)</label>
        <div className="sm:col-span-2"><ErrorNote error={create.error} /><Button type="submit" busy={create.isPending}>Create assignment</Button></div>
      </form></Card>}
    </div>
  );
}

export function TeamTab({ data, canOwn }: { data: any; canOwn: boolean }) {
  const [email, setEmail] = useState('');
  const [duty, setDuty] = useState('author');
  const add = useAction(() => [`/courses/${data.course.id}/collaborators`, { method: 'POST', body: { email, duty } }], () => setEmail(''));
  return (
    <Card title="Authors and assessors">
      {data.collaborators.length === 0 ? <Empty title="No collaborators" /> : <Table head={['Name', 'Email', 'Duty']}>{data.collaborators.map((c: any) => <tr key={c.email + c.duty}><td>{c.name}</td><td>{c.email}</td><td><Badge tone="brand">{c.duty}</Badge></td></tr>)}</Table>}
      {canOwn && <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}><input aria-label="Collaborator email" className="input !w-72" type="email" required placeholder="email@edusphere.test" value={email} onChange={(e) => setEmail(e.target.value)} /><select aria-label="Duty" className="input !w-32" value={duty} onChange={(e) => setDuty(e.target.value)}><option>author</option><option>assessor</option></select><Button type="submit" busy={add.isPending}>Add</Button></form>}
      <div className="mt-2"><ErrorNote error={add.error} /></div>
    </Card>
  );
}

export function AnalyticsTab({ courseId, canOwn }: { courseId: number; canOwn: boolean }) {
  const query = useApi(`/analytics/courses/${courseId}`);
  const reconcile = useAction(() => [`/courses/${courseId}/reconcile`, { method: 'POST' }]);
  return (
    <Query query={query}>{(r: any) => !r.available ? (
      <Card><p role="status" className="font-semibold text-amber-800">The analytics service is unavailable. Showing basic counts from the main database.</p><p className="mt-2 text-sm">{r.summary.learners} learners · {r.summary.completed} completed</p><Button className="mt-3" variant="secondary" onClick={() => query.refetch()}>Retry</Button></Card>
    ) : (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Completion rate" value={`${r.summary.completion_rate}%`} /><Stat label="Average progress" value={`${r.summary.average_progress}%`} /><Stat label="Average score" value={r.summary.average_score === null ? '—' : `${r.summary.average_score}%`} /><Stat label="At risk" value={r.summary.at_risk} /></div>
        <Card title="Progress distribution (learners)"><div className="flex h-40 items-end gap-4">{Object.entries(r.summary.progress_distribution as Record<string, number>).map(([band, n]) => <div key={band} className="flex h-full flex-1 flex-col items-center justify-end gap-1"><span className="text-sm font-semibold">{n}</span><div className="w-full max-w-20 rounded-t bg-brand-600" style={{ height: `${(n / Math.max(1, r.summary.learners)) * 75}%` }} /><span className="text-xs text-slate-500">{band}%</span></div>)}</div></Card>
        <Card title="Learner indicators" action={canOwn && <Button variant="secondary" busy={reconcile.isPending} onClick={() => reconcile.mutate()}>Reconcile completion</Button>}>
          <ErrorNote error={reconcile.error} />
          {r.learners.length === 0 ? <Empty title="No learners enrolled" /> : <Table head={['Learner', 'Progress', 'Avg score', 'Inactive', 'Risk', 'Reasons']}>{r.learners.map((l: any) => <tr key={l.learner_id}><td className="font-semibold">{l.name}</td><td>{l.progress}%</td><td>{l.average_score === null ? '—' : `${l.average_score}%`}</td><td>{l.days_inactive} d</td><td><Badge tone={l.risk === 'high' ? 'red' : l.risk === 'medium' ? 'amber' : 'green'}>{l.risk}</Badge></td><td>{l.reasons.join(', ').replaceAll('_', ' ') || '—'}</td></tr>)}</Table>}
          <dl className="mt-4 text-xs text-slate-500">{Object.entries(r.rules as Record<string, string>).map(([k, text]) => <div key={k}><dt className="inline font-semibold">{k.replaceAll('_', ' ')}: </dt><dd className="inline">{text}</dd></div>)}</dl>
        </Card>
      </div>
    )}</Query>
  );
}

export const HistoryTab = ({ data }: { data: any }) => (
  <Card title="Change history">{data.history.length === 0 ? <Empty title="No changes recorded" /> : <Table head={['When', 'Who', 'Change', 'Details']}>{data.history.map((h: any) => <tr key={h.id}><td className="whitespace-nowrap">{when(h.created_at)}</td><td>{h.actor}</td><td>{h.action}</td><td className="font-mono text-xs">{JSON.stringify(h.details)}</td></tr>)}</Table>}</Card>
);
