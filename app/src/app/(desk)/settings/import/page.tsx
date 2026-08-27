/**
 * Import — bring a customer list or a book of invoices in from a spreadsheet.
 *
 * This screen exists because the accounting connector does not. Waiting for a relay on
 * the client's office PC before the CRM has a single customer in it would leave the
 * product undemonstrable for weeks; a spreadsheet they already have works today, and the
 * same planner will serve the connector when it lands.
 *
 * The shape is upload → review → confirm, never upload → done. See the API route for
 * why a plan is shown first.
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

import { getSession } from '@/lib/auth/session';
import { columnsFor } from '@/lib/import/plan';
import { ImportPanel } from '@/components/desk/ImportPanel';

export const metadata: Metadata = {
  title: 'Import — CardDesk',
  description: 'Bring your customers and order history in from a spreadsheet.',
};

export default async function ImportPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.user.role !== 'manager') redirect('/capture');

  // The column lists are rendered on the server from the same constants the parser uses,
  // so the documented headers cannot drift from the accepted ones.
  const customerColumns = columnsFor('CUSTOMERS').map((c) => ({
    hint: c.hint, required: c.required, example: c.aliases[0],
  }));
  const orderColumns = columnsFor('ORDERS').map((c) => ({
    hint: c.hint, required: c.required, example: c.aliases[0],
  }));

  return (
    <div className="space-y-6 pb-16">
      <Link
        href="/settings"
        className="focus-ring inline-flex items-center gap-2 rounded-control text-body-sm text-text-muted transition-colors duration-pop ease-out hover:duration-0 hover:text-text"
      >
        <ArrowLeft size={15} strokeWidth={1.75} />
        Settings
      </Link>

      <header>
        <h1 className="font-figure text-display text-text">Import</h1>
        <p className="mt-1 max-w-prose text-lede text-text-secondary">
          Export a customer list or an invoice register from Tally, Excel or anywhere else,
          and load it here. Nothing is written until you have seen what will happen.
        </p>
      </header>

      <ImportPanel customerColumns={customerColumns} orderColumns={orderColumns} />
    </div>
  );
}
