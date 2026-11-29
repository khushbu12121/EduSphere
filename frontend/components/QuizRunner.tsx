'use client';
import { useEffect, useRef, useState } from 'react';
import { Button, Card } from './ui';

export interface Attempt {
  id: number; attempt_no: number; expires_at: string | null; server_now: string;
  questions: { key: string; prompt: string; type: 'single' | 'multiple'; points: number; options: { id: string; text: string }[] }[];
}

/** Collects answers only. Scoring, attempt limits and the deadline are enforced by the server. */
export function QuizRunner({ attempt, busy, onSubmit }: { attempt: Attempt; busy?: boolean; onSubmit: (answers: Record<string, string[]>) => void }) {
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  // Countdown uses the server clock, so a wrong device clock does not change the time shown.
  const initial = attempt.expires_at ? Math.max(0, Math.floor((Date.parse(attempt.expires_at) - Date.parse(attempt.server_now)) / 1000)) : null;
  const [left, setLeft] = useState(initial);
  const latest = useRef(answers);
  latest.current = answers;
  const sent = useRef(false);

  useEffect(() => {
    if (initial === null) return;
    const end = Date.now() + initial * 1000;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.round((end - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0 && !sent.current) { sent.current = true; onSubmit(latest.current); }
    }, 1000);
    return () => clearInterval(timer);
  }, [attempt.id]);

  const toggle = (key: string, option: string, multiple: boolean) =>
    setAnswers((a) => ({ ...a, [key]: !multiple ? [option] : a[key]?.includes(option) ? a[key].filter((o) => o !== option) : [...(a[key] ?? []), option] }));
  const answered = attempt.questions.filter((q) => answers[q.key]?.length).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-700">
        <span>Attempt {attempt.attempt_no} · {answered}/{attempt.questions.length} answered</span>
        {left !== null && <span aria-label="Time remaining">⏱ {left > 86400 ? `${Math.floor(left / 86400)} days left` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</span>}
      </div>
      {attempt.questions.map((q, i) => (
        <Card key={q.key}>
          <fieldset><legend className="mb-3 font-semibold">{i + 1}. {q.prompt} <span className="text-xs font-normal text-slate-500">({q.points} pt · {q.type === 'multiple' ? 'select all that apply' : 'select one'})</span></legend>
            <div className="space-y-2">{q.options.map((o) => (
              <label key={o.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                <input type={q.type === 'multiple' ? 'checkbox' : 'radio'} name={q.key} checked={answers[q.key]?.includes(o.id) ?? false} onChange={() => toggle(q.key, o.id, q.type === 'multiple')} />{o.text}
              </label>))}</div>
          </fieldset>
        </Card>))}
      <Button busy={busy} onClick={() => { if (answered === attempt.questions.length || window.confirm('Some questions are unanswered. Submit anyway?')) onSubmit(answers); }}>Submit attempt</Button>
    </div>
  );
}
