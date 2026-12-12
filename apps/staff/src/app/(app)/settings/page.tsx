'use client';

import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { type AuditEventDTO, PRIVACY_LINE, formatDate, formatTime } from '@wellmora/shared';
import { Badge, Button, Card, Dialog, EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { ROLE_LABEL, useAuth } from '@/lib/auth';

interface QueueHealth {
  backend: string;
  cache: string;
  liveVideoRooms: number;
  queues: Array<{ name: string; waiting: number; delayed: number; active: number; completed: number; failed: number }>;
  repeatable: Array<{ name: string; pattern: string; next: string | null }>;
}
interface NotificationRow {
  id: string;
  channel: string;
  to: string;
  body: string;
  status: string;
  createdAt: string;
}

const ENTITIES = ['', 'patient', 'visit', 'prescription', 'lab_result', 'appointment', 'video_room', 'message', 'user', 'demo'];

export default function SettingsPage() {
  const { user, can, logout } = useAuth();
  return (
    <>
      <PageHeader eyebrow={PRIVACY_LINE} title="Settings" />
      <div className="space-y-6">
        <Card className="min-w-0 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Your account</h2>
          <p className="mt-1 break-words text-muted">
            {user?.name} · {ROLE_LABEL[user!.role]} · {user?.email}
          </p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => void logout()}>
            Sign out
          </Button>
        </Card>
        {can('admin') ? (
          <>
            <AuditLog />
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <Queues />
              <DemoReset />
            </div>
            <Notifications />
          </>
        ) : (
          <Card>
            <EmptyState title="The audit log is visible to admins" detail="Sign in as the demo admin to see every record view, with user, time and reason." />
          </Card>
        )}
      </div>
    </>
  );
}

function AuditLog() {
  const [entity, setEntity] = useState('');
  const q = useInfiniteQuery({
    queryKey: ['audit', entity],
    initialPageParam: '' as string,
    queryFn: ({ pageParam }) =>
      api<{ events: AuditEventDTO[]; nextCursor: string | null }>(`/audit-events?limit=50${entity ? `&entity=${entity}` : ''}${pageParam ? `&cursor=${pageParam}` : ''}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: 15_000,
  });
  const events = q.data?.pages.flatMap((p) => p.events) ?? [];

  return (
    <Card className="min-w-0 p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Audit log</h2>
          <p className="text-sm text-muted">Every read or change of a record: who, what, when and why.</p>
        </div>
        <label className="flex w-full items-center gap-2 text-sm sm:w-auto">
          Entity
          <select value={entity} onChange={(e) => setEntity(e.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-white px-3 text-base sm:flex-none">
            {ENTITIES.map((e) => (
              <option key={e} value={e}>
                {e || 'All'}
              </option>
            ))}
          </select>
        </label>
      </div>
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.isLoading ? (
        <LoadingRows rows={8} />
      ) : !events.length ? (
        <EmptyState title="No events" />
      ) : (
        <div>
          <ul className="divide-y divide-line md:hidden" data-testid="audit-cards">
            {events.map((e) => (
              <li key={e.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="tabular-nums text-muted">
                    {formatDate(e.createdAt)} {formatTime(e.createdAt)}
                  </p>
                  <Badge tone={e.action === 'denied' ? 'red' : e.action === 'read' ? 'gray' : 'teal'} className="text-xs">
                    {e.action}
                  </Badge>
                </div>
                <p>
                  {e.user ? (
                    <>
                      {e.user.name} <span className="text-muted">· {ROLE_LABEL[e.user.role]}</span>
                    </>
                  ) : (
                    <span className="text-muted">System</span>
                  )}
                </p>
                <p className="text-muted">
                  {e.entity} · <span className="break-all font-mono text-xs">{e.entityId}</span>
                </p>
                {e.reason && <p>Reason: {e.reason}</p>}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm" data-testid="audit-table">
            <thead>
              <tr className="border-b border-line text-xs font-semibold uppercase tracking-wider text-muted">
                <th scope="col" className="px-2 pb-2">Time</th>
                <th scope="col" className="px-2 pb-2">User</th>
                <th scope="col" className="px-2 pb-2">Action</th>
                <th scope="col" className="px-2 pb-2">Entity</th>
                <th scope="col" className="px-2 pb-2">Record id</th>
                <th scope="col" className="px-2 pb-2">Reason</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id} className="border-b border-line last:border-0">
                  <td className="whitespace-nowrap px-2 py-2.5 tabular-nums text-muted">
                    {formatDate(e.createdAt)} {formatTime(e.createdAt)}
                  </td>
                  <td className="px-2 py-2.5">
                    {e.user ? (
                      <>
                        {e.user.name} <span className="text-muted">· {ROLE_LABEL[e.user.role]}</span>
                      </>
                    ) : (
                      <span className="text-muted">System</span>
                    )}
                  </td>
                  <td className="px-2 py-2.5">
                    <Badge tone={e.action === 'denied' ? 'red' : e.action === 'read' ? 'gray' : 'teal'} className="text-xs">
                      {e.action}
                    </Badge>
                  </td>
                  <td className="px-2 py-2.5">{e.entity}</td>
                  <td className="max-w-[160px] truncate px-2 py-2.5 font-mono text-xs text-muted" title={e.entityId}>
                    {e.entityId}
                  </td>
                  <td className="px-2 py-2.5">{e.reason ?? <span className="text-muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          {q.hasNextPage && (
            <Button variant="outline" size="sm" className="mt-4" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>
              Load more
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

function Queues() {
  const q = useQuery({ queryKey: ['queues'], queryFn: () => api<QueueHealth>('/admin/queues'), refetchInterval: 10_000 });
  return (
    <Card className="min-w-0 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">Queue health</h2>
      {q.isError ? (
        <ErrorState error={q.error} />
      ) : !q.data ? (
        <LoadingRows rows={3} />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">
            Backend: {q.data.backend} · Cache: {q.data.cache} · Live video rooms: {q.data.liveVideoRooms}
          </p>
          <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-muted">
                <th scope="col" className="pb-2">Queue</th>
                <th scope="col" className="pb-2">Delayed</th>
                <th scope="col" className="pb-2">Active</th>
                <th scope="col" className="pb-2">Done</th>
                <th scope="col" className="pb-2">Failed</th>
              </tr>
            </thead>
            <tbody>
              {q.data.queues.map((x) => (
                <tr key={x.name} className="border-b border-line last:border-0">
                  <td className="py-2 font-medium">{x.name}</td>
                  <td className="py-2 tabular-nums">{x.delayed + x.waiting}</td>
                  <td className="py-2 tabular-nums">{x.active}</td>
                  <td className="py-2 tabular-nums">{x.completed}</td>
                  <td className="py-2 tabular-nums">{x.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <ul className="mt-3 space-y-1 break-words text-sm text-muted">
            {q.data.repeatable.map((r) => (
              <li key={r.name}>
                {r.name}: <code>{r.pattern}</code> {r.next && `· next ${formatDate(r.next)} ${formatTime(r.next)}`}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function DemoReset() {
  const [open, setOpen] = useState(false);
  const { logout } = useAuth();
  const reset = useMutation({
    mutationFn: () => api<{ appointments: number }>('/admin/reset-demo', { method: 'POST' }),
    onSuccess: () => setTimeout(() => void logout(), 1500),
  });
  return (
    <Card className="min-w-0 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">Reset demo</h2>
      <p className="mt-1 text-sm text-muted">Wipes every table and reseeds the fictional clinic for today. Everyone is signed out.</p>
      {reset.isSuccess ? (
        <p role="status" className="mt-4 rounded-lg bg-mint-wash p-3 text-sm">
          Reset done: {reset.data.appointments} appointments seeded. Signing you out…
        </p>
      ) : (
        <Button variant="danger" className="mt-4" onClick={() => setOpen(true)}>
          Reset demo data
        </Button>
      )}
      {reset.isError && (
        <p role="alert" className="mt-2 text-sm text-red-800">
          {(reset.error as Error).message}
        </p>
      )}
      <Dialog open={open} onOpenChange={setOpen} title="Reset the demo?" description="All changes are lost and every session ends.">
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Keep data
          </Button>
          <Button
            variant="danger"
            disabled={reset.isPending}
            onClick={() => {
              setOpen(false);
              reset.mutate();
            }}
          >
            Reset now
          </Button>
        </div>
      </Dialog>
    </Card>
  );
}

function Notifications() {
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ notifications: NotificationRow[] }>('/admin/notifications').then((r) => r.notifications) });
  return (
    <Card className="min-w-0 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">SMS and push log</h2>
      <p className="mb-3 text-sm text-muted">SMS is never sent in this demo. The text is written here instead.</p>
      {!q.data ? (
        <LoadingRows rows={3} />
      ) : !q.data.length ? (
        <EmptyState title="No notifications yet" detail="Book, reschedule or cancel an appointment to see one." />
      ) : (
        <ul className="divide-y divide-line text-sm">
          {q.data.slice(0, 20).map((n) => (
            <li key={n.id} className="flex flex-wrap gap-3 py-2.5">
              <span className="w-32 shrink-0 tabular-nums text-muted">
                {formatDate(n.createdAt)} {formatTime(n.createdAt)}
              </span>
              <Badge tone={n.channel === 'sms' ? 'blue' : 'teal'} className="text-xs">
                {n.channel} · {n.status}
              </Badge>
              <span className="text-muted">{n.to}</span>
              <span className="min-w-0 flex-1 basis-full sm:basis-[200px]">{n.body}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
