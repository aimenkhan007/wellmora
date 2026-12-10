import { useState } from 'preact/hooks';

/** CTA form. Posts to the demo API, which stores the email only and books nothing. */
export default function RequestVisit({ apiUrl }: { apiUrl: string }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<{ kind: 'idle' | 'sending' | 'done' | 'error'; message?: string }>({ kind: 'idle' });

  async function submit(e: Event) {
    e.preventDefault();
    setState({ kind: 'sending' });
    try {
      const res = await fetch(`${apiUrl}/public/visit-requests`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error?.message ?? 'Please check the email address');
      setState({ kind: 'done', message: body.message });
      setEmail('');
    } catch (err) {
      setState({ kind: 'error', message: err instanceof Error && err.message !== 'Failed to fetch' ? err.message : 'The demo API is waking up. Try again in a minute.' });
    }
  }

  return (
    <form onSubmit={submit} class="w-full" noValidate>
      <div class="flex flex-col gap-3 sm:flex-row">
        <label for="cta-email" class="sr-only">
          Email address
        </label>
        <input
          id="cta-email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
          class="min-h-12 flex-1 rounded-xl border-0 bg-white px-4 text-ink placeholder:text-muted"
        />
        <button type="submit" disabled={state.kind === 'sending'} class="min-h-12 rounded-xl bg-mint px-6 font-semibold text-deep hover:bg-mint/90 disabled:opacity-60">
          {state.kind === 'sending' ? 'Sending…' : 'Request a visit'}
        </button>
      </div>
      <p role="status" class={`mt-3 min-h-6 text-sm ${state.kind === 'error' ? 'text-amber-200' : 'text-mint'}`}>
        {state.message ?? ''}
      </p>
    </form>
  );
}
