'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Button, ErrorNote, Field } from './ui';

export interface Question { key: string; prompt: string; type: 'single' | 'multiple'; options: { id: string; text: string }[]; correct: string[]; points: number }
const LETTERS = 'abcdefgh';
export const blankQuestion = (n: number): Question => ({ key: `q${n}-${Date.now().toString(36)}`, prompt: '', type: 'single', points: 1, correct: ['a'], options: [{ id: 'a', text: '' }, { id: 'b', text: '' }] });

export function QuestionEditor({ questions, onChange, lockKeys = false }: { questions: Question[]; onChange: (q: Question[]) => void; lockKeys?: boolean }) {
  const [csvError, setCsvError] = useState<unknown>(null);
  const [rowErrors, setRowErrors] = useState<{ row: number; message: string }[]>([]);
  const patch = (i: number, change: Partial<Question>) => onChange(questions.map((q, j) => (j === i ? { ...q, ...change } : q)));

  async function importCsv(file: File) {
    setCsvError(null); setRowErrors([]);
    try {
      const result = await api('/questions/import', { method: 'POST', body: { csv: await file.text() } });
      if (result.errors.length) setRowErrors(result.errors); else onChange(result.questions);
    } catch (e) { setCsvError(e); }
  }
  return (
    <div className="space-y-4">
      {questions.map((q, i) => (
        <fieldset key={q.key} className="space-y-2 rounded-xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-semibold">Question {i + 1}</legend>
          <Field label="Prompt"><input className="input" value={q.prompt} onChange={(e) => patch(i, { prompt: e.target.value })} /></Field>
          <div className="flex flex-wrap gap-3">
            <select aria-label="Question type" className="input !w-48" value={q.type} onChange={(e) => patch(i, { type: e.target.value as Question['type'], correct: q.correct.slice(0, 1) })}><option value="single">Single choice</option><option value="multiple">Multiple choice</option></select>
            <label className="flex items-center gap-2 text-sm">Points<input className="input !w-20" type="number" min={1} value={q.points} onChange={(e) => patch(i, { points: Number(e.target.value) })} /></label>
          </div>
          <p className="text-xs text-slate-500">Tick the correct answer(s).</p>
          {q.options.map((o, k) => (
            <div key={o.id} className="flex items-center gap-2">
              <input aria-label={`Option ${o.id} is correct`} type={q.type === 'single' ? 'radio' : 'checkbox'} name={`correct-${q.key}`} checked={q.correct.includes(o.id)}
                onChange={() => patch(i, { correct: q.type === 'single' ? [o.id] : q.correct.includes(o.id) ? q.correct.filter((c) => c !== o.id) : [...q.correct, o.id] })} />
              <input aria-label={`Option ${o.id} text`} className="input" value={o.text} onChange={(e) => patch(i, { options: q.options.map((x, m) => (m === k ? { ...x, text: e.target.value } : x)) })} />
            </div>))}
          <div className="flex gap-2">
            {q.options.length < 8 && <Button variant="secondary" onClick={() => patch(i, { options: [...q.options, { id: LETTERS[q.options.length], text: '' }] })}>+ Option</Button>}
            {!lockKeys && questions.length > 1 && <Button variant="danger" onClick={() => onChange(questions.filter((_, j) => j !== i))}>Remove question</Button>}
          </div>
        </fieldset>))}
      {!lockKeys && <div className="flex flex-wrap items-center gap-3"><Button variant="secondary" onClick={() => onChange([...questions, blankQuestion(questions.length + 1)])}>+ Question</Button>
        <label className="text-sm">or import CSV <input type="file" accept=".csv" onChange={(e) => e.target.files?.[0] && importCsv(e.target.files[0])} /></label></div>}
      <ErrorNote error={csvError} />
      {rowErrors.length > 0 && <ul role="alert" className="text-sm text-rose-700">{rowErrors.map((r) => <li key={r.row}>Row {r.row}: {r.message}</li>)}</ul>}
    </div>
  );
}
