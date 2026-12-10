import { Card, EmptyState, PageHeader } from '@/components/ui';

export const metadata = { title: 'Billing' };

export default function BillingPage() {
  return (
    <>
      <PageHeader eyebrow="Not part of this demo" title="Billing" />
      <Card>
        <EmptyState
          title="Billing is outside the scope of this demo"
          detail="Wellmora focuses on scheduling, records, video visits and the audit log. No payment data is collected anywhere in this project."
        />
      </Card>
    </>
  );
}
