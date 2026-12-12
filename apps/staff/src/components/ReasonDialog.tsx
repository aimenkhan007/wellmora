'use client';

import { useState } from 'react';
import { ACCESS_REASONS } from '@wellmora/shared';
import { Button, Dialog } from './ui';

/** Asks why a staff member is opening a record. The answer goes into the audit log. */
export function ReasonDialog({ open, patientLabel, onChoose, onCancel }: { open: boolean; patientLabel: string; onChoose: (r: string) => void; onCancel: () => void }) {
  const [choice, setChoice] = useState<string>(ACCESS_REASONS[0]);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onCancel()}
      title="Reason for opening this record"
      description={`Opening ${patientLabel}. Your name, the time and this reason are written to the audit log.`}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onChoose(choice);
        }}
      >
        <fieldset className="space-y-2">
          <legend className="sr-only">Reason</legend>
          {ACCESS_REASONS.map((r) => (
            <label key={r} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line px-4 py-3 has-[:checked]:border-brand has-[:checked]:bg-mint-wash">
              <input type="radio" name="reason" value={r} checked={choice === r} onChange={() => setChoice(r)} className="h-5 w-5 shrink-0 accent-brand" />
              {r}
            </label>
          ))}
        </fieldset>
        <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onCancel}>
            Go back
          </Button>
          <Button type="submit">Open record</Button>
        </div>
      </form>
    </Dialog>
  );
}
