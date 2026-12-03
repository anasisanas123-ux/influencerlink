import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { creatorEarnings } from "@/lib/services/queries";
import { creatorBalance } from "@/lib/services/wallet";
import { MonthBars } from "@/components/month-bars";
import { Badge, ButtonLink, Card, Empty, Page, Pkr, Stat, date } from "@/components/ui";

export const metadata = { title: "Earnings" };

export default async function Earnings() {
  const u = await requireUser("creator");
  const db = await getDb();
  const [e, wallet] = await Promise.all([creatorEarnings(db, u.id), creatorBalance(db, u.id)]);
  const paidOut = e.payouts.filter((p) => p.status === "paid").reduce((a, p) => a + p.amountPkr, 0);

  return (
    <Page title="Earnings" subtitle="Everything released to you, after the 15% platform fee." actions={<ButtonLink href="/creator">Withdraw</ButtonLink>}>
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Total earned" value={<Pkr v={wallet.earned} />} />
        <Stat label="Paid out" value={<Pkr v={paidOut} />} />
        <Stat label="Available" value={<Pkr v={wallet.available} />} />
        <Stat label="Still in escrow" value={<Pkr v={wallet.inEscrow} />} hint="Released as work is approved" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Earnings by month">
            {e.monthly.length ? <MonthBars data={e.monthly} label="Earnings per month" /> : <Empty>No earnings yet.</Empty>}
          </Card>
          <Card title="Payments received">
            {e.releases.length === 0 ? (
              <Empty>Nothing released yet.</Empty>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {e.releases.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <Link href={`/bookings/${r.bookingId}`} className="font-medium text-brand hover:underline">{r.title}</Link>
                      <div className="text-xs text-ink-soft">{r.brandName} · {r.milestone ?? "Milestone"} · {date(r.at)}</div>
                    </div>
                    <Pkr v={r.amountPkr} className="font-semibold" />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <Card title="Payouts">
          {e.payouts.length === 0 ? (
            <Empty>No payouts yet.</Empty>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {e.payouts.map((p) => (
                <li key={p.id} className="py-2.5">
                  <div className="flex justify-between gap-2">
                    <Pkr v={p.amountPkr} className="font-medium" />
                    <Badge tone={p.status === "paid" ? "good" : p.status === "rejected" ? "bad" : "warn"}>{p.status}</Badge>
                  </div>
                  <div className="text-xs text-ink-soft">{p.method} · {date(p.createdAt)}{p.reference ? ` · ref ${p.reference}` : ""}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </Page>
  );
}
