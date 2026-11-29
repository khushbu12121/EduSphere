'use client';
import { useState, type FormEvent } from 'react';
import { useAuth } from '@/lib/auth';
import { useAction, useApi } from '@/lib/hooks';
import { fieldErrors, registerSchema } from '@/lib/validation';
import { Badge, Button, Card, Empty, ErrorNote, Field, PageHeader, Query, Table, when } from '@/components/ui';

const ROLES = ['learner', 'instructor', 'author', 'assessor', 'admin'];

function Users() {
  const me = useAuth().user!;
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'learner' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const query = useApi(`/admin/users?${new URLSearchParams({ search, page: String(page) })}`);
  const update = useAction((u: any) => [`/admin/users/${u.id}`, { method: 'PUT', body: { role: u.role, isActive: u.is_active } }]);
  const create = useAction(() => ['/admin/users', { method: 'POST', body: form }], () => setForm({ name: '', email: '', password: '', role: 'learner' }));
  const submit = (e: FormEvent) => { e.preventDefault(); const invalid = fieldErrors(registerSchema, form); setErrors(invalid ?? {}); if (!invalid) create.mutate(); };
  return (
    <Card title="Users and roles" action={<input className="input !w-56" type="search" aria-label="Search users" placeholder="Search users…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />}>
      <ErrorNote error={update.error ?? create.error} />
      <Query query={query}>{(d: any) => (<>
        {d.items.length === 0 ? <Empty title="No users found" /> : <Table head={['Name', 'Email', 'Role', 'Status', '']}>{d.items.map((u: any) => (
          <tr key={u.id}><td className="font-semibold">{u.name}</td><td>{u.email}</td>
            <td><select aria-label={`Role for ${u.name}`} className="input !w-32" value={u.role} disabled={u.id === me.id} onChange={(e) => update.mutate({ ...u, role: e.target.value })}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></td>
            <td><Badge tone={u.is_active ? 'green' : 'red'}>{u.is_active ? 'Active' : 'Disabled'}</Badge></td>
            <td>{u.id !== me.id && <Button variant="secondary" onClick={() => update.mutate({ ...u, is_active: !u.is_active })}>{u.is_active ? 'Disable' : 'Enable'}</Button>}</td></tr>))}</Table>}
        <div className="mt-3 flex items-center gap-3 text-sm"><Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span>{d.total} users · page {page}</span><Button variant="secondary" disabled={page * d.pageSize >= d.total} onClick={() => setPage(page + 1)}>Next</Button></div>
      </>)}</Query>
      <form onSubmit={submit} noValidate className="mt-6 grid items-start gap-3 border-t border-slate-100 pt-4 md:grid-cols-5">
        <Field label="Name" error={errors.name}><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Email" error={errors.email}><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Password" error={errors.password}><input className="input" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Field label="Role"><select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Button type="submit" className="mt-6" busy={create.isPending}>Add user</Button>
      </form>
    </Card>
  );
}

export default function AdminPage() {
  const ops = useApi('/admin/operations');
  const retry = useAction((id: number) => [`/admin/jobs/${id}/retry`, { method: 'POST' }]);
  return (
    <>
      <PageHeader title="Administration" subtitle="Users, audit history and background jobs" />
      <div className="space-y-6">
        <Users />
        <Query query={ops}>{(d: any) => (<>
          <Card title="Background jobs" action={<div className="flex gap-2">{d.jobs.map((j: any) => <Badge key={j.status} tone={j.status === 'failed' ? 'red' : j.status === 'done' ? 'green' : 'amber'}>{j.status}: {j.count}</Badge>)}</div>}>
            <ErrorNote error={retry.error} />
            {d.failed.length === 0 ? <p className="text-sm text-slate-500">No failed jobs.</p> : <Table head={['Job', 'Attempts', 'Last error', '']}>{d.failed.map((j: any) => <tr key={j.id}><td>{j.type} #{j.id}</td><td>{j.attempts}</td><td>{j.last_error}</td><td><Button onClick={() => retry.mutate(j.id)}>Retry</Button></td></tr>)}</Table>}
            <h3 className="mb-1 mt-4 text-sm font-semibold">Sandbox email outbox</h3>
            {d.emails.length === 0 ? <p className="text-sm text-slate-500">No emails yet. Start the worker process to deliver queued jobs.</p> : <ul className="text-sm text-slate-600">{d.emails.map((e: any, i: number) => <li key={i}>{e.to_email} — {e.subject}</li>)}</ul>}
          </Card>
          <Card title="Audit log">{d.audit.length === 0 ? <Empty title="No audit entries" /> : <Table head={['When', 'Actor', 'Action', 'Record', 'Details']}>{d.audit.map((a: any) => <tr key={a.id}><td className="whitespace-nowrap">{when(a.created_at)}</td><td>{a.actor ?? 'System'}</td><td>{a.action}</td><td>{a.entity} #{a.entity_id}</td><td className="font-mono text-xs">{JSON.stringify(a.details)}</td></tr>)}</Table>}</Card>
        </>)}</Query>
      </div>
    </>
  );
}
