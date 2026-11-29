'use client';
import { useParams } from 'next/navigation';
import { useApi } from '@/lib/hooks';
import { Badge, Card, Query, when } from '@/components/ui';

export default function VerifyPage() {
  const { serial } = useParams<{ serial: string }>();
  const query = useApi(`/certificates/verify/${encodeURIComponent(serial)}`);
  return (
    <main className="mx-auto max-w-lg p-6">
      <h1 className="mb-4 text-2xl font-bold">EduSphere certificate verification</h1>
      <Query query={query}>{(c: any) => <Card><Badge tone={c.valid ? 'green' : 'red'}>{c.valid ? 'Valid certificate' : 'Revoked certificate'}</Badge><p className="mt-3 text-lg font-bold">{c.learner_name}</p><p>{c.course_title}</p><p className="mt-2 text-sm text-slate-500">Issued {when(c.issued_at)} · {c.serial}</p></Card>}</Query>
    </main>
  );
}
