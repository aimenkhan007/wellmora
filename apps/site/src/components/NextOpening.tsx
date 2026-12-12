import { useEffect, useState } from 'preact/hooks';
import { fetchClinicians, formatClock, isToday } from './live';

/** Hero card: the next live video opening with Dr. Siddiqui, from the demo API. */
export default function NextOpening({ apiUrl, appUrl }: { apiUrl: string; appUrl: string }) {
  const [text, setText] = useState('Checking the schedule…');
  useEffect(() => {
    fetchClinicians(apiUrl).then((rows) => {
      const iso = rows?.find((c) => c.name === 'Dr. Omar Siddiqui')?.nextVideoOpening;
      if (!rows) setText('Open the app to see live openings.');
      else if (!iso) setText('No openings in the next two weeks.');
      else {
        const d = new Date(iso);
        const dayText = isToday(iso) ? 'today' : d.toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long' });
        setText(`Next opening ${dayText} at ${formatClock(iso)}, video visit, 20 minutes.`);
      }
    });
  }, [apiUrl]);
  return (
    <div class="w-full max-w-sm rounded-3xl bg-deep p-5 text-white shadow-2xl shadow-teal/20">
      <div class="flex items-center gap-3">
        <div class="flex h-11 w-11 items-center justify-center rounded-full bg-mint font-bold text-deep" aria-hidden="true">
          OS
        </div>
        <div>
          <p class="font-semibold">Dr. Omar Siddiqui</p>
          <p class="text-sm text-white/70">Internal medicine</p>
        </div>
      </div>
      <p class="mt-4 rounded-xl bg-white/10 p-3 text-sm leading-relaxed" aria-live="polite">
        {text}
      </p>
      <a href={`${appUrl}/book`} class="mt-3 flex min-h-12 items-center justify-center rounded-xl bg-mint text-center font-semibold text-deep hover:bg-mint/90">
        Reserve this slot
      </a>
    </div>
  );
}
