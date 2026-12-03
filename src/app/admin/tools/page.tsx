import { sql } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { AdminNav } from "@/components/admin-nav";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, Notice, Page, Stat } from "@/components/ui";
import { DEMO_PASSWORD } from "@/lib/demo/data";
import { resetDemoAction, runJobsAction } from "../actions";

export const metadata = { title: "Admin tools" };
// Reloading the demo data takes several seconds on a remote database.
export const maxDuration = 60;

export default async function Tools() {
  await requireUser("admin");
  const db = await getDb();
  const n = sql<number>`count(*)::int`;
  const [[users], [bookings], [ledger], [messages]] = await Promise.all([
    db.select({ n }).from(s.users),
    db.select({ n }).from(s.bookings),
    db.select({ n }).from(s.ledgerEntries),
    db.select({ n }).from(s.messages),
  ]);

  return (
    <Page title="Tools">
      <AdminNav active="/admin/tools" />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Users" value={Number(users.n)} />
        <Stat label="Bookings" value={Number(bookings.n)} />
        <Stat label="Ledger entries" value={Number(ledger.n)} />
        <Stat label="Messages" value={Number(messages.n)} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Run scheduled jobs now">
          <ActionForm action={runJobsAction} submitLabel="Run now" submitVariant="secondary">
            <p className="text-sm text-ink-soft">Auto-approves submissions whose review window has passed, and re-scores every creator&apos;s authenticity. Normally this runs daily (scores monthly).</p>
          </ActionForm>
        </Card>
        <Card title="Reset demo data">
          <ActionForm action={resetDemoAction} submitLabel="Delete everything and reload demo data" submitVariant="danger" confirm="This deletes ALL users (except admins), bookings, payments and messages, then reloads the demo data. Continue?">
            <Notice tone="bad">
              Deletes every brand, creator, booking, payment, message and review, including anything created by testers, then loads fresh demo data
              (6 brands, 30 creators, 41 bookings; password <code>{DEMO_PASSWORD}</code>). Admin accounts are kept.
            </Notice>
            <Field label='Type RESET to confirm'>
              <Input name="confirm" required pattern="RESET" autoComplete="off" />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </Page>
  );
}
