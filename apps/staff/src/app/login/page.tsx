'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ATTRIBUTION, DEMO_LABEL, PRIVACY_LINE } from '@wellmora/shared';
import { Logo } from '@/components/Logo';
import { Button, Card, Input, Label } from '@/components/ui';
import { useAuth } from '@/lib/auth';

interface DemoAccounts {
  password: string;
  accounts: Array<{ email: string; name: string; role: string; label: string }>;
}

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Public demo login page: lists the seeded fictional accounts.
  const demo = useQuery({
    queryKey: ['demo-accounts'],
    queryFn: async () => (await fetch('/api/demo/accounts')).json() as Promise<DemoAccounts>,
    retry: 3,
    retryDelay: 4000, // the free API host can take about a minute to wake
  });

  async function signIn(e?: FormEvent, preset?: { email: string; password: string }) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(preset?.email ?? email, preset?.password ?? password);
      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in');
    } finally {
      setBusy(false);
    }
  }

  const staffAccounts = demo.data?.accounts.filter((a) => a.role !== 'patient') ?? [];

  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <section className="on-dark flex flex-col justify-between bg-deep p-6 text-white sm:p-10 lg:p-14">
        <Logo />
        <div className="my-8 max-w-md sm:my-12">
          <p className="mb-3 inline-block rounded-full bg-mint px-3 py-1 text-xs font-semibold text-deep">{DEMO_LABEL}</p>
          <h1 className="text-[28px] font-bold leading-tight sm:text-4xl">Staff workspace for Harborview Health Group</h1>
          <p className="mt-4 text-white/85">Schedules, records and video visits in one place. {PRIVACY_LINE}</p>
        </div>
        <p className="max-w-lg text-sm leading-relaxed text-white/75">{ATTRIBUTION}</p>
      </section>

      <section className="flex items-center justify-center px-4 py-8 sm:p-8">
        <div className="w-full max-w-md">
          <h2 className="text-2xl font-bold">Sign in</h2>
          <p className="mb-6 mt-1 text-muted">Use a demo account below, or type one in.</p>
          <form onSubmit={signIn} className="space-y-4" noValidate>
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            {error && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <Card className="mt-8 p-4 sm:p-5">
            <h3 className="font-semibold">Demo accounts</h3>
            {demo.isLoading && <p className="mt-2 text-sm text-muted">Waking the demo API. This can take up to a minute on the free host…</p>}
            {demo.isError && <p className="mt-2 text-sm text-red-800">The demo API is not reachable right now.</p>}
            {demo.data && (
              <>
                <p className="mt-1 text-sm text-muted">
                  Fictional accounts, reset nightly. Password: <code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-ink">{demo.data.password}</code>
                </p>
                <ul className="mt-3 divide-y divide-line">
                  {staffAccounts.map((a) => (
                    <li key={a.email} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:py-2.5">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{a.name}</p>
                        <p className="break-all text-sm text-muted sm:truncate sm:break-normal">
                          {a.label} · {a.email}
                        </p>
                      </div>
                      <Button size="sm" variant="outline" className="w-full shrink-0 sm:w-auto" disabled={busy} onClick={() => void signIn(undefined, { email: a.email, password: demo.data.password })}>
                        Sign in as {a.label.toLowerCase()}
                      </Button>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-muted">The patient account (maya@wellmora.demo) is for the patient app.</p>
              </>
            )}
          </Card>
        </div>
      </section>
    </div>
  );
}
