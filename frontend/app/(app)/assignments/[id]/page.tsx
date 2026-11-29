'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { api, toBase64 } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useApi } from '@/lib/hooks';
import { fieldErrors, submissionSchema } from '@/lib/validation';
import { Badge, Button, Card, Empty, ErrorNote, Field, PageHeader, Query, when } from '@/components/ui';

function SubmitForm({ assignmentId }: { assignmentId: string }) {
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [invalid, setInvalid] = useState<string>();
  const [uploadError, setUploadError] = useState<unknown>(null);
  const uploaded = useRef<{ file: File; id: number } | null>(null);
  // One key per distinct piece of work: retrying the same content cannot create a second submission.
  const key = useRef({ signature: '', value: '' });
  const submit = useAction((fileId: number | null) => {
    const signature = JSON.stringify([body, fileId]);
    if (key.current.signature !== signature) key.current = { signature, value: crypto.randomUUID() };
    return [`/assignments/${assignmentId}/submissions`, { method: 'POST', body: { body, fileId }, headers: { 'idempotency-key': key.current.value } }];
  });

  async function send(event: FormEvent) {
    event.preventDefault();
    const errors = fieldErrors(submissionSchema, { body });
    setInvalid(errors?.body);
    if (errors) return;
    setUploadError(null);
    try {
      if (file && uploaded.current?.file !== file) {
        const saved = await api('/files', { method: 'POST', body: { name: file.name, mime: file.type, base64: await toBase64(file) } });
        uploaded.current = { file, id: saved.id };
      }
      submit.mutate(file ? uploaded.current!.id : null);
    } catch (e) { setUploadError(e); }
  }
  return (
    <Card title="Submit your work">
      <form onSubmit={send} noValidate className="space-y-3">
        <Field label="Your answer" error={invalid}><textarea className="input min-h-40" value={body} onChange={(e) => setBody(e.target.value)} /></Field>
        <Field label="Attachment (optional: PDF, TXT, PNG, JPG or ZIP, 2 MB max)"><input type="file" accept=".pdf,.txt,.png,.jpg,.jpeg,.zip" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" /></Field>
        <ErrorNote error={uploadError ?? submit.error} />
        <Button type="submit" busy={submit.isPending}>Submit assignment</Button>
      </form>
    </Card>
  );
}

export default function AssignmentPage() {
  const { id } = useParams<{ id: string }>();
  const isLearner = useAuth().user!.role === 'learner';
  const query = useApi(`/assignments/${id}`);
  return (
    <Query query={query}>{(a: any) => {
      const latest = a.submissions[0];
      return (
        <>
          <PageHeader title={a.title} subtitle={a.course_title} action={<Link href={`/courses/${a.course_id}`} className="text-sm font-semibold text-brand-700">← Course overview</Link>} />
          <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
            <div className="space-y-4">
              <Card title="Instructions"><p className="whitespace-pre-wrap text-sm text-slate-700">{a.instructions}</p><p className="mt-3 text-xs text-slate-500">Due {when(a.due_at)} · Late work {a.allow_late ? 'accepted and flagged' : 'not accepted'} · Pass mark {a.pass_percent}%</p></Card>
              {isLearner && (!latest || latest.status === 'returned') && <SubmitForm assignmentId={id} />}
              <Card title="Submissions and feedback">
                {a.submissions.length === 0 ? <Empty title="Nothing submitted yet" /> : a.submissions.map((s: any) => (
                  <article key={s.id} className="mb-3 rounded-xl border border-slate-100 p-4 text-sm">
                    <div className="mb-2 flex flex-wrap gap-2"><b>Revision {s.revision}</b><Badge tone={s.status === 'graded' ? 'green' : 'amber'}>{s.status}</Badge>{s.is_late && <Badge tone="red">Late</Badge>}<span className="text-slate-400">{when(s.submitted_at)}</span></div>
                    <p className="whitespace-pre-wrap">{s.body}</p>{s.file_url && <a href={s.file_url} className="font-semibold text-brand-700">Download attachment</a>}
                    {s.feedback && <div className="mt-3 rounded-lg bg-brand-50 p-3"><p className="font-semibold">Score {s.score}/{s.max_score}</p><p>{s.feedback}</p></div>}
                  </article>))}
              </Card>
            </div>
            <Card title="Rubric" className="self-start"><ul className="space-y-2 text-sm">{a.rubric.map((r: any) => <li key={r.id} className="flex justify-between gap-2"><span>{r.label}</span><b>{r.max_points} pts</b></li>)}</ul></Card>
          </div>
        </>
      );
    }}</Query>
  );
}
