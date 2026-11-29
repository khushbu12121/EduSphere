'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useApi } from '@/lib/hooks';
import { VideoPlayer } from '@/components/VideoPlayer';
import { Badge, Button, Card, ErrorNote, PageHeader, Progress, Query, cx } from '@/components/ui';

export default function LessonPage() {
  const { id } = useParams<{ id: string }>();
  const isLearner = useAuth().user!.role === 'learner';
  const lesson = useApi(`/lessons/${id}`);
  const course = useApi(`/courses/${(lesson.data as any)?.course_id}`, Boolean(lesson.data));
  const complete = useAction(() => [`/lessons/${id}/progress`, { method: 'PUT', body: { positionSeconds: (lesson.data as any)?.position_seconds ?? 0, completed: true } }]);
  const savePosition = useCallback((positionSeconds: number) => {
    if (isLearner) api(`/lessons/${id}/progress`, { method: 'PUT', body: { positionSeconds, completed: false } }).catch(() => {});
  }, [id, isLearner]);

  return (
    <Query query={lesson}>{(l: any) => {
      const c = course.data as any;
      const flat: any[] = c ? c.topics.flatMap((t: any) => t.lessons) : [];
      const next = flat[flat.findIndex((x) => x.id === l.id) + 1];
      return (
        <>
          <PageHeader title={l.title} subtitle={c?.title} action={<Link href={`/courses/${l.course_id}`} className="text-sm font-semibold text-brand-700">← Course overview</Link>} />
          <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
            <div className="space-y-4">
              {l.video_url && <VideoPlayer key={l.id} url={l.video_url} start={l.position_seconds} onPosition={savePosition} />}
              <Card title="Lesson notes"><p className="whitespace-pre-wrap text-sm leading-7 text-slate-700">{l.content}</p>
                {l.file_url && <a href={l.file_url} className="mt-3 inline-block font-semibold text-brand-700">Download lesson file ↓</a>}</Card>
              <ErrorNote error={complete.error} />
              <div className="flex flex-wrap items-center gap-3">
                {l.completed ? <Badge tone="green">Completed</Badge> : isLearner && <Button busy={complete.isPending} onClick={() => complete.mutate()}>Mark as complete</Button>}
                {next && (!isLearner || !next.locked) && <Link href={`/lessons/${next.id}`} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold">Next lesson →</Link>}
              </div>
            </div>
            <Card title="Course outline" className="self-start">
              {c?.enrollment && <div className="mb-4"><Progress value={c.enrollment.progress} label="Course progress" /></div>}
              {c?.topics.map((t: any) => (
                <div key={t.id} className="mb-3"><p className="mb-1 text-xs font-bold uppercase text-slate-400">{t.title}</p>
                  {t.lessons.map((x: any) => isLearner && x.locked
                    ? <p key={x.id} className="rounded-lg px-2 py-1.5 text-sm text-slate-400">🔒 {x.title}</p>
                    : <Link key={x.id} href={`/lessons/${x.id}`} aria-current={x.id === l.id ? 'page' : undefined} className={cx('block rounded-lg px-2 py-1.5 text-sm', x.id === l.id ? 'bg-brand-50 font-semibold text-brand-700' : 'hover:bg-slate-50')}>{x.completed ? '✓ ' : '○ '}{x.title}</Link>)}
                </div>))}
            </Card>
          </div>
        </>
      );
    }}</Query>
  );
}
