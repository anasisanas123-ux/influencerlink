import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { adminQueues } from "@/lib/services/queries";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Field, Input, PLATFORM_LABEL, Page, Pkr, Select, Stat, Textarea, date } from "@/components/ui";
import * as A from "./actions";
import { AdminNav } from "@/components/admin-nav";

export const metadata = { title: "Review queue" };

export default async function AdminPage() {
  await requireUser("admin");
  const q = await adminQueues(await getDb());

  return (
    <Page title="Review queue" subtitle="Everything that needs a human decision.">
      <AdminNav active="/admin" />
      <div className="mb-6 grid gap-4 sm:grid-cols-5">
        <Stat label="Held in escrow" value={<Pkr v={Number(q.totals.held)} />} />
        <Stat label="Gross bookings (GMV)" value={<Pkr v={Number(q.totals.gmv)} />} />
        <Stat label="Commission earned" value={<Pkr v={Number(q.totals.commission)} />} />
        <Stat label="Featured & premium sales" value={<Pkr v={q.totals.subscriptions} />} />
        <Stat label="Refunds to brands" value={<Pkr v={Number(q.totals.refundsOwed)} />} hint="Return manually in test mode" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={`Disputes (${q.disputes.length})`}>
          {q.disputes.length === 0 ? <Empty>No open disputes.</Empty> : (
            <ul className="space-y-5">
              {q.disputes.map(({ d, title, milestone, amountPkr, openedByName, priority }) => (
                <li key={d.id} className="rounded-lg border border-line p-3 text-sm">
                  <Link href={`/bookings/${d.bookingId}`} className="font-medium text-brand hover:underline">{title}</Link>{priority && <> <Badge tone="info">Premium: priority</Badge></>}
                  <div className="text-xs text-ink-soft">{milestone} · <Pkr v={amountPkr} /> · opened by {openedByName} on {date(d.createdAt)}</div>
                  <p className="mt-2">{d.reason}</p>
                  <ActionForm action={A.resolveDisputeAction} submitLabel="Resolve & move funds" className="mt-3" confirm="Move the funds as decided? This cannot be undone.">
                    <input type="hidden" name="disputeId" value={d.id} />
                    <Field label="Share paid to the creator">
                      <Select name="creatorPct" defaultValue="100">
                        {[100, 75, 50, 25, 0].map((p) => <option key={p} value={p}>{p}%{p === 100 ? " (release in full)" : p === 0 ? " (full refund)" : ""}</option>)}
                      </Select>
                    </Field>
                    <Textarea name="note" rows={2} required minLength={10} placeholder="Explanation sent to both parties" />
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={`Authenticity flags (${q.reports.length})`}>
          {q.reports.length === 0 ? <Empty>Nothing flagged.</Empty> : (
            <ul className="space-y-5">
              {q.reports.map(({ r, name }) => (
                <li key={r.id} className="rounded-lg border border-line p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <Link href={`/creators/${r.creatorId}`} className="font-medium text-brand hover:underline">{name}</Link>
                    <Badge tone={r.score < 40 ? "bad" : r.score < 75 ? "warn" : "good"}>{r.score}/100</Badge>
                  </div>
                  <ul className="mt-2 space-y-1 text-xs">
                    {r.flags.map((f, i) => <li key={i}><Badge tone={f.severity === "high" ? "bad" : f.severity === "medium" ? "warn" : "none"}>{f.severity}</Badge> {f.detail}</li>)}
                  </ul>
                  <ActionForm action={A.reviewReportAction} submitLabel="Save decision" submitVariant="secondary" className="mt-3">
                    <input type="hidden" name="reportId" value={r.id} />
                    <Select name="decision" defaultValue="confirmed">
                      <option value="confirmed">Confirm: fake engagement (score capped at 30, hidden from recommendations)</option>
                      <option value="cleared">Clear: false alarm (score raised to 75)</option>
                    </Select>
                    <Input name="note" required minLength={5} placeholder="Reason" />
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={`Submitted despite failed checks (${q.forcedSubmissions.length})`}>
          {q.forcedSubmissions.length === 0 ? <Empty>None.</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {q.forcedSubmissions.map(({ sub, bookingId, milestone }) => (
                <li key={sub.id} className="py-2">
                  <Link href={`/bookings/${bookingId}`} className="text-brand hover:underline">{milestone}</Link>
                  <p className="text-xs text-ink-soft">Creator&apos;s explanation: {sub.notes}</p>
                  <ul className="text-xs text-red-700">{sub.checks.filter((c) => c.status === "fail").map((c, i) => <li key={i}>✗ {c.detail}</li>)}</ul>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={`Unverified accounts (${q.unverified.length})`}>
          {q.unverified.length === 0 ? <Empty>All accounts verified.</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {q.unverified.map(({ a, name }) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 py-2">
                  <div className="flex-1">
                    <strong>{name}</strong> · {PLATFORM_LABEL[a.platform]}{" "}
                    {a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer nofollow" className="text-brand hover:underline">@{a.handle}</a> : `@${a.handle}`}
                    <div className="text-xs text-ink-soft">Bio should contain <code>{a.verificationCode}</code></div>
                  </div>
                  <ActionForm action={A.verifyAccountAction} submitLabel="Code found: verify" submitVariant="secondary">
                    <input type="hidden" name="accountId" value={a.id} />
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={`Payout requests (${q.payouts.length})`} className="lg:col-span-2">
          {q.payouts.length === 0 ? <Empty>No pending payouts.</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {q.payouts.map(({ p, name, priority }) => (
                <li key={p.id} className="flex flex-wrap items-end gap-4 py-3">
                  <div className="flex-1">
                    <strong>{name}</strong>{priority && <> <Badge tone="info">Premium: priority</Badge></>} · <Pkr v={p.amountPkr} /> → {p.method}
                    <div className="text-xs text-ink-soft">Requested {date(p.createdAt)}</div>
                  </div>
                  <ActionForm action={A.payoutAction} submitLabel="Save" submitVariant="secondary" className="flex items-end gap-2 space-y-0">
                    <input type="hidden" name="payoutId" value={p.id} />
                    <Select name="decision" defaultValue="paid"><option value="paid">Sent</option><option value="rejected">Reject</option></Select>
                    <Input name="reference" placeholder="Transfer ref / TID" />
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </Page>
  );
}
