'use client';
import { useState, type FormEvent } from 'react';
import { courseSchema, fieldErrors } from '@/lib/validation';
import { Button, Field } from './ui';

export interface CourseValues { title: string; description: string; category: string; level: string; priceCents: number; sequential: boolean }
export const emptyCourse: CourseValues = { title: '', description: '', category: '', level: 'beginner', priceCents: 0, sequential: true };

export function CourseForm({ initial, label, busy, onSave }: { initial: CourseValues; label: string; busy?: boolean; onSave: (v: CourseValues) => void }) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = (e: FormEvent) => { e.preventDefault(); const invalid = fieldErrors(courseSchema, v); setErrors(invalid ?? {}); if (!invalid) onSave(v); };
  return (
    <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2">
      <Field label="Title" error={errors.title}><input className="input" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
      <Field label="Category" error={errors.category}><input className="input" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} /></Field>
      <div className="sm:col-span-2"><Field label="Description"><textarea className="input" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field></div>
      <Field label="Level"><select className="input" value={v.level} onChange={(e) => setV({ ...v, level: e.target.value })}><option>beginner</option><option>intermediate</option><option>advanced</option></select></Field>
      <Field label="Price in ₹ (0 = free)"><input className="input" type="number" min={0} value={v.priceCents / 100} onChange={(e) => setV({ ...v, priceCents: Math.round(Math.max(0, Number(e.target.value)) * 100) })} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.sequential} onChange={(e) => setV({ ...v, sequential: e.target.checked })} />Unlock lessons in order</label>
      <div className="sm:col-span-2"><Button type="submit" busy={busy}>{label}</Button></div>
    </form>
  );
}
