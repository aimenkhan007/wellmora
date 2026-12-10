'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { PatientSummaryDTO } from '@wellmora/shared';
import { usePatientSearch } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { Dialog } from './ui';

function useDebounced<T>(value: T, ms = 200) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Accessible combobox for finding a patient by name or MRN.
 * Arrow keys move, Enter picks, Escape closes.
 */
export function PatientCombobox({
  onPick,
  placeholder = 'Search patient name or MRN…',
  autoFocus,
  className,
  inputClassName,
}: {
  onPick: (p: PatientSummaryDTO) => void;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  inputClassName?: string;
}) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = useDebounced(text.trim());
  const { data, isFetching } = usePatientSearch(q, q.length >= 2);
  const listId = useId();
  const results = q.length >= 2 ? (data ?? []) : [];
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const pick = (p: PatientSummaryDTO) => {
    onPick(p);
    setOpen(false);
    setText('');
  };

  return (
    <div ref={wrapRef} className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
      <input
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        aria-label="Search patients by name or MRN"
        autoFocus={autoFocus}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter' && results[active]) {
            e.preventDefault();
            pick(results[active]);
          } else if (e.key === 'Escape') setOpen(false);
        }}
        className={cn('h-14 w-full rounded-xl border border-line bg-white pl-11 pr-4 text-[16px] placeholder:text-muted focus:border-brand focus:outline-none', inputClassName)}
      />
      {open && q.length >= 2 && (
        <ul id={listId} role="listbox" className="absolute z-30 mt-2 max-h-80 w-full overflow-auto rounded-xl border border-line bg-white p-1 shadow-lg">
          {results.length === 0 && <li className="px-4 py-3 text-sm text-muted">{isFetching ? 'Searching…' : 'No patients match'}</li>}
          {results.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn('cursor-pointer rounded-lg px-4 py-2.5', i === active && 'bg-mint-wash')}
            >
              <p className="font-semibold text-ink">{p.name}</p>
              <p className="text-sm text-muted">
                {p.age} · MRN {p.mrn}
                {p.primaryClinician ? ` · ${p.primaryClinician.name}` : ''}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Header search that opens the patient record. */
export function PatientSearch({ className }: { className?: string }) {
  const router = useRouter();
  return <PatientCombobox className={className} onPick={(p) => router.push(`/patients/${p.id}`)} />;
}

/** Ctrl/Cmd + K opens patient search from anywhere. */
export function CommandSearch() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Find a patient" description="Search by name or MRN. Shortcut: Ctrl or Cmd + K.">
      <PatientCombobox
        autoFocus
        onPick={(p) => {
          setOpen(false);
          router.push(`/patients/${p.id}`);
        }}
      />
      <div className="h-64" />
    </Dialog>
  );
}
