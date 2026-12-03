import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { LEDGER_LABEL, adminTransactions } from "@/lib/services/queries";
import { PRODUCTS } from "@/lib/domain/products";
import { AdminNav } from "@/components/admin-nav";
import { Badge, Card, Empty, Page, Pkr, date } from "@/components/ui";

export const metadata = { title: "Transactions" };

const TONE = { escrow_in: "info", release_creator: "good", commission: "none", refund_brand: "warn" } as const;

export default async function AdminTransactions() {
  await requireUser("admin");
  const t = await adminTransactions(await getDb());
  return (
    <Page title="Transactions" subtitle="Every money movement: escrow ledger, paid extras and payouts.">
      <AdminNav active="/admin/transactions" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Escrow ledger (latest 300)" className="lg:col-span-2">
          {t.ledger.length === 0 ? <Empty>No entries.</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {t.ledger.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-3 py-2">
                  <Badge tone={TONE[l.type]}>{LEDGER_LABEL[l.type]}</Badge>
                  <div className="min-w-0 flex-1">
                    <Link href={`/bookings/${l.bookingId}`} className="text-brand hover:underline">{l.title}</Link>
                    <div className="truncate text-xs text-ink-soft">{date(l.at)}{l.note ? ` · ${l.note}` : ""}</div>
                  </div>
                  <Pkr v={l.amountPkr} className="font-medium" />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="space-y-6">
          <Card title="Paid extras">
            {t.purchases.length === 0 ? <Empty>None.</Empty> : (
              <ul className="divide-y divide-line text-sm">
                {t.purchases.map(({ p, name }) => (
                  <li key={p.id} className="py-2">
                    <div className="flex justify-between gap-2"><span>{PRODUCTS[p.product].name}</span><Pkr v={p.amountPkr} /></div>
                    <div className="text-xs text-ink-soft">{name} · {date(p.completedAt)} · {p.provider}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Payouts">
            {t.payouts.length === 0 ? <Empty>None.</Empty> : (
              <ul className="divide-y divide-line text-sm">
                {t.payouts.map(({ p, name }) => (
                  <li key={p.id} className="py-2">
                    <div className="flex justify-between gap-2"><span>{name}</span><Pkr v={p.amountPkr} /></div>
                    <div className="text-xs text-ink-soft">
                      <Badge tone={p.status === "paid" ? "good" : p.status === "rejected" ? "bad" : "warn"}>{p.status}</Badge> {date(p.createdAt)}{p.reference ? ` · ${p.reference}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </Page>
  );
}
