import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { brandPayments } from "@/lib/services/queries";
import { PRODUCTS } from "@/lib/domain/products";
import { Card, Empty, Page, Pkr, Stat, date } from "@/components/ui";

export const metadata = { title: "Payments" };

export default async function Payments() {
  const u = await requireUser("brand");
  const p = await brandPayments(await getDb(), u.id);
  return (
    <Page title="Payments" subtitle="Money paid into escrow, refunds, and paid extras.">
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Paid into escrow" value={<Pkr v={p.totals.paidIn} />} />
        <Stat label="Held right now" value={<Pkr v={p.totals.held} />} hint="Not yet released to creators" />
        <Stat label="Refunded to you" value={<Pkr v={p.totals.refunded} />} />
        <Stat label="Extras" value={<Pkr v={p.totals.extras} />} hint="Premium and featured" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Escrow activity" className="lg:col-span-2">
          {p.ledger.length === 0 ? (
            <Empty>No payments yet.</Empty>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {p.ledger.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link href={`/bookings/${l.bookingId}`} className="font-medium text-brand hover:underline">{l.title}</Link>
                    <div className="text-xs text-ink-soft">{l.creatorName} · {l.type === "escrow_in" ? "Paid into escrow" : "Refund"} · {date(l.at)}</div>
                  </div>
                  <Pkr v={l.amountPkr} className={l.type === "refund_brand" ? "font-semibold text-emerald-700" : "font-semibold"} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Premium purchases">
          {p.purchases.length === 0 ? (
            <Empty>None. <Link href="/upgrade" className="text-brand underline">See Brand Premium</Link></Empty>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {p.purchases.map((x) => (
                <li key={x.id} className="py-2.5">
                  <div className="flex justify-between"><span>{PRODUCTS[x.product].name}</span><Pkr v={x.amountPkr} /></div>
                  <div className="text-xs text-ink-soft">{date(x.periodStart)} – {date(x.periodEnd)}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </Page>
  );
}
