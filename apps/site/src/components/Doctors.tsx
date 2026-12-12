import { useEffect, useState } from 'preact/hooks';
import type { SiteClinician } from '../data/site';
import { fetchClinicians, openingLabel } from './live';

interface Props {
  initial: SiteClinician[];
  apiUrl: string;
  appUrl: string;
}

/** "Meet your care team": specialty filter plus live next-opening times from the demo API. */
export default function Doctors({ initial, apiUrl, appUrl }: Props) {
  const [clinicians, setClinicians] = useState(initial);
  const [live, setLive] = useState<'loading' | 'ok' | 'offline'>('loading');
  const [filter, setFilter] = useState('All');

  useEffect(() => {
    fetchClinicians(apiUrl).then((rows) => {
      if (!rows) return setLive('offline');
      // Merge by name so the static order and copy stay, with live openings added.
      setClinicians(initial.map((c) => ({ ...c, nextVideoOpening: rows.find((r) => r.name === c.name)?.nextVideoOpening ?? null })));
      setLive('ok');
    });
  }, [apiUrl, initial]);

  const specialties = ['All', ...Array.from(new Set(initial.map((c) => c.specialty))).sort()];
  const shown = filter === 'All' ? clinicians : clinicians.filter((c) => c.specialty === filter);

  return (
    <div>
      <div class="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0" role="group" aria-label="Filter by specialty">
        {specialties.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={filter === s}
            onClick={() => setFilter(s)}
            class={`min-h-11 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition ${
              filter === s ? 'border-teal bg-teal text-white' : 'border-line bg-white text-ink hover:border-teal'
            }`}
          >
            {s}
          </button>
        ))}
      </div>
      <p class="sr-only" aria-live="polite">
        {shown.length} clinician{shown.length === 1 ? '' : 's'} shown
      </p>
      <ul class="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {shown.map((c) => (
          <li key={c.id} class="rounded-2xl border border-line bg-white p-5 md:p-6">
            <div class="flex h-14 w-14 items-center justify-center rounded-full bg-teal text-lg font-bold text-white" aria-hidden="true">
              {c.initials}
            </div>
            <h3 class="mt-4 text-lg font-semibold">{c.name}</h3>
            <p class="mt-1 text-sm text-muted">
              {c.specialty} · {c.yearsExperience} years
            </p>
            <p class="mt-1 text-sm text-muted">
              Next video opening:{' '}
              <strong class="font-semibold text-ink">{live === 'loading' ? '…' : live === 'offline' ? 'see the app' : openingLabel(c.nextVideoOpening)}</strong>
            </p>
            <a
              href={`${appUrl}/book`}
              class="mt-5 flex min-h-11 items-center justify-center rounded-xl border-2 border-teal px-4 text-center text-sm font-semibold text-teal hover:bg-mint-soft"
            >
              Book with Dr. {c.name.split(' ').slice(-1)[0]}
            </a>
          </li>
        ))}
      </ul>
      {live === 'offline' ? (
        <p class="mt-4 text-sm text-muted">The demo API is waking up (free hosting sleeps when idle). Live openings will show on the next visit.</p>
      ) : null}
    </div>
  );
}
