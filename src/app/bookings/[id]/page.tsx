import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getBookingDetail } from "@/lib/services/queries";
import { runAutoReleases } from "@/lib/services/bookings";
import { FINAL_MILESTONE_STATUSES, heldBalance } from "@/lib/domain/escrow";
import { youtubeEnabled } from "@/lib/integrations/youtube";
import { ActionForm } from "@/components/action-form";
import { Badge, ButtonLink, Card, Checkbox, Field, Input, Notice, PLATFORM_LABEL, Page, Pkr, Select, StatusBadge, Textarea, cx, date } from "@/components/ui";
import * as A from "../actions";

export default async function BookingPage({ params, searchParams }: PageProps<"/bookings/[id]">) {
  const u = await requireUser();
  const { id } = await params;
  const { payment } = await searchParams;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const db = await getDb();

  // Apply any overdue auto-approvals now rather than waiting for the daily cron.
  await runAutoReleases(db, new Date(), id);
  const d = await getBookingDetail(db, id);
  if (!d) notFound();
  const { b } = d;
  const isBrand = u.id === b.brandId;
  const isCreator = u.id === b.creatorId;
  if (!isBrand && !isCreator && u.role !== "admin") notFound();

  const total = d.milestones.reduce((s, m) => s + m.amountPkr, 0);
  const held = heldBalance(d.ledger);
  const work = d.milestones.filter((m) => m.kind === "work");
  const hidden = <input type="hidden" name="bookingId" value={b.id} />;
  const now = d.fetchedAt.getTime();
  const myReview = d.reviews.find((r) => r.fromUserId === u.id);

  return (
    <Page
      title={b.title}
      subtitle={
        <>
          <Link href={`/brands/${b.brandId}`} className="text-brand hover:underline">{d.brandName}</Link> ×{" "}
          <Link href={`/creators/${b.creatorId}`} className="text-brand hover:underline">{d.creatorName}</Link> · {b.type === "ugc" ? "UGC" : "Dedicated post"} on {PLATFORM_LABEL[b.platform]} · <StatusBadge status={b.status} />
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {payment === "failed" && b.status === "awaiting_payment" && <Notice tone="bad">The payment did not go through. Nothing was charged to escrow; you can try again.</Notice>}
          {/* ---- next step banner ---- */}
          {b.status === "proposed" && isCreator && (
            <Card title="New offer: review and sign">
              <p className="mb-3 text-sm">
                {d.brandName} offers <Pkr v={total} className="font-semibold" /> (you receive 85% as each milestone is approved). Read the agreement below before accepting.
              </p>
              <div className="flex flex-wrap gap-3">
                <ActionForm action={A.accept} submitLabel="Accept & sign agreement">{hidden}</ActionForm>
                <ActionForm action={A.cancel} submitLabel="Decline" submitVariant="secondary" confirm="Decline this offer?">{hidden}</ActionForm>
              </div>
            </Card>
          )}
          {b.status === "proposed" && isBrand && (
            <Notice>Waiting for {d.creatorName} to accept the offer.</Notice>
          )}
          {b.status === "awaiting_payment" && isBrand && (
            <Card title="Fund escrow to start">
              <p className="mb-3 text-sm">
                {d.creatorName} accepted. Pay <Pkr v={total} className="font-semibold" /> into escrow. The money is held by InfluenceLink and only released when you approve each milestone.
              </p>
              <div className="flex flex-wrap gap-3">
                <ButtonLink href={`/bookings/${b.id}/pay`}>Pay with JazzCash</ButtonLink>
                <ActionForm action={A.cancel} submitLabel="Cancel booking" submitVariant="secondary" confirm="Cancel this booking?">{hidden}</ActionForm>
              </div>
            </Card>
          )}
          {b.status === "awaiting_payment" && isCreator && <Notice>Waiting for {d.brandName} to fund escrow. Don&apos;t start work until it&apos;s funded.</Notice>}

          {/* ---- milestones ---- */}
          <Card title="Milestones" actions={<span className="text-sm text-ink-soft">In escrow: <Pkr v={held} className="font-semibold text-ink" /></span>}>
            <ol className="space-y-4">
              {d.milestones.map((m) => {
                const subs = d.submissions.filter((x) => x.milestoneId === m.id);
                const latest = subs[0];
                const earlierOpen = work.some((w) => w.seq < m.seq && !FINAL_MILESTONE_STATUSES.has(w.status));
                const active = b.status === "in_progress";
                const overdue = m.status === "pending" && m.dueDate && m.dueDate.getTime() < now;
                const isPublishStep = m.kind === "work" && m.id === work[work.length - 1]?.id;
                const openDispute = d.disputes.find((x) => x.milestoneId === m.id && x.status === "open");
                const resolved = d.disputes.find((x) => x.milestoneId === m.id && x.status === "resolved");
                return (
                  <li key={m.id} className={cx("rounded-lg border p-4", m.status === "submitted" && isBrand ? "border-amber-300 bg-amber-50/40" : "border-line")}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{m.seq}. {m.title}</span>
                      <StatusBadge status={m.status} />
                      {overdue && <Badge tone="bad">Overdue</Badge>}
                      <Pkr v={m.amountPkr} className="ml-auto text-sm font-semibold" />
                    </div>
                    <div className="mt-1 text-xs text-ink-soft">
                      {m.dueDate && <>Due {date(m.dueDate)} · </>}
                      {m.status === "submitted" && m.reviewDeadline && <>Auto-approves {date(m.reviewDeadline)} · </>}
                      {m.kind === "bonus" && <>PKR {b.bonusPer1kViewsPkr.toLocaleString()} per 1,000 views, measured {b.bonusMeasureAfterDays} days after posting · </>}
                      {m.measuredViews != null && <>{m.measuredViews.toLocaleString()} views · </>}
                      {m.earnedPkr != null && <>earned <Pkr v={m.earnedPkr} /></>}
                    </div>

                    {latest && (
                      <div className="mt-3 rounded-md bg-canvas p-3 text-sm">
                        <div>
                          Submitted <a href={latest.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-brand hover:underline">{latest.url}</a>
                          <span className="text-xs text-ink-soft"> · {date(latest.createdAt)}</span>
                        </div>
                        {latest.notes && <p className="mt-1 text-ink-soft">“{latest.notes}”</p>}
                        <ul className="mt-2 space-y-1 text-xs">
                          {latest.checks.map((c, i) => (
                            <li key={i} className={c.status === "pass" ? "text-emerald-800" : c.status === "warn" ? "text-amber-800" : "text-red-700"}>
                              {c.status === "pass" ? "✓" : c.status === "warn" ? "!" : "✗"} {c.detail}
                            </li>
                          ))}
                        </ul>
                        {latest.feedback && <p className="mt-2 text-xs"><strong>Brand feedback:</strong> {latest.feedback}</p>}
                      </div>
                    )}

                    {openDispute && <Notice tone="bad">Disputed: {openDispute.reason}. The InfluenceLink team is reviewing it; the money stays in escrow.</Notice>}
                    {resolved && <p className="mt-2 text-xs text-ink-soft">Dispute resolved: {resolved.creatorPct}% to creator. {resolved.resolutionNote}</p>}

                    {/* creator: submit work */}
                    {active && isCreator && m.kind === "work" && (m.status === "pending" || m.status === "revision_requested") && !earlierOpen && (
                      <details className="mt-3" open={m.status === "revision_requested"}>
                        <summary className="cursor-pointer text-sm font-medium text-brand">{m.status === "revision_requested" ? "Submit revised work" : "Submit work"}</summary>
                        <ActionForm action={A.submitWorkAction} submitLabel="Submit for approval" className="mt-3">
                          {hidden}
                          <input type="hidden" name="milestoneId" value={m.id} />
                          <Field label={isPublishStep && b.type === "dedicated" ? `Link to the live ${PLATFORM_LABEL[b.platform]} post` : "Link to the content (Drive, Dropbox, WeTransfer…)"}>
                            <Input name="url" type="url" required />
                          </Field>
                          <Field label="Notes for the brand">
                            <Textarea name="notes" rows={2} />
                          </Field>
                          {b.requirements.mustShowProduct && <Checkbox name="productShown" label="The product is clearly shown" />}
                          {isPublishStep && b.type === "dedicated" && (
                            <Checkbox name="tagsAndDisclosure" label={`The post includes ${[...b.requirements.hashtags, ...b.requirements.mentions].join(" ") || "the required tags"} and is disclosed as a paid promotion`} />
                          )}
                          {b.type === "ugc" && <Checkbox name="rawFilesIncluded" label="Full-quality files are included" />}
                          <Checkbox name="force" label="Submit anyway if an automatic check fails (explain why in the notes)" />
                        </ActionForm>
                      </details>
                    )}
                    {active && isCreator && m.kind === "work" && m.status === "pending" && earlierOpen && <p className="mt-2 text-xs text-ink-soft">Unlocks when the previous milestone is approved.</p>}

                    {/* brand: review */}
                    {active && isBrand && m.status === "submitted" && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        <ActionForm action={A.approve} submitLabel={m.kind === "bonus" ? "Accept views & pay bonus" : "Approve & release payment"} confirm="Release this payment to the creator? This cannot be undone.">
                          {hidden}
                          <input type="hidden" name="milestoneId" value={m.id} />
                        </ActionForm>
                        <details className="sm:col-span-2">
                          <summary className="cursor-pointer text-sm font-medium text-brand">Request changes</summary>
                          <ActionForm action={A.revise} submitLabel="Send feedback" submitVariant="secondary" className="mt-2">
                            {hidden}
                            <input type="hidden" name="milestoneId" value={m.id} />
                            <Textarea name="feedback" rows={2} placeholder="What should be changed?" required minLength={10} />
                          </ActionForm>
                        </details>
                      </div>
                    )}

                    {/* bonus */}
                    {active && m.kind === "bonus" && (m.status === "pending" || m.status === "revision_requested") && work.every((w) => FINAL_MILESTONE_STATUSES.has(w.status)) && (
                      <div className="mt-3 space-y-3">
                        {b.platform === "youtube" && youtubeEnabled() ? (
                          <ActionForm action={A.measureViews} submitLabel="Measure views from YouTube now" submitVariant="secondary">
                            {hidden}
                            <input type="hidden" name="milestoneId" value={m.id} />
                          </ActionForm>
                        ) : (
                          isCreator && (
                            <ActionForm action={A.reportViews} submitLabel="Report views" submitVariant="secondary">
                              {hidden}
                              <input type="hidden" name="milestoneId" value={m.id} />
                              <div className="grid gap-3 sm:grid-cols-2">
                                <Field label="Views on the post"><Input name="views" type="number" min={0} required /></Field>
                                <Field label="Screenshot link"><Input name="evidenceUrl" type="url" required /></Field>
                              </div>
                            </ActionForm>
                          )
                        )}
                      </div>
                    )}

                    {/* disputes */}
                    {active && !openDispute && ((["submitted", "revision_requested"].includes(m.status) && (isBrand || isCreator)) || (overdue && isBrand)) && (
                      <details className="mt-3">
                        <summary className="cursor-pointer text-xs text-red-700">Open a dispute</summary>
                        <ActionForm action={A.dispute} submitLabel="Open dispute" submitVariant="danger" className="mt-2">
                          {hidden}
                          <input type="hidden" name="milestoneId" value={m.id} />
                          <Textarea name="reason" rows={3} minLength={20} required placeholder="What went wrong? The InfluenceLink team will read the brief, the work and your messages." />
                        </ActionForm>
                      </details>
                    )}
                  </li>
                );
              })}
            </ol>
            {b.status === "in_progress" && isCreator && (
              <details className="mt-4">
                <summary className="cursor-pointer text-xs text-ink-soft">Can&apos;t finish this booking?</summary>
                <ActionForm action={A.withdrawAction} submitLabel="Withdraw and refund the brand" submitVariant="danger" className="mt-2" confirm="Refund all unfinished milestones to the brand?">
                  {hidden}
                </ActionForm>
              </details>
            )}
          </Card>

          {/* ---- chat ---- */}
          <Card title="Messages">
            <ul className="max-h-[28rem] space-y-3 overflow-y-auto pr-1">
              {d.messages.map((msg) => (
                <li key={msg.id} className={cx("text-sm", !msg.senderId && "text-ink-soft")}>
                  {msg.senderId ? (
                    <div className={cx("rounded-lg px-3 py-2", msg.senderId === u.id ? "ml-8 bg-brand-soft" : "mr-8 bg-canvas")}>
                      <div className="text-xs font-medium">{msg.senderName}</div>
                      <p className="whitespace-pre-line">{msg.body}</p>
                    </div>
                  ) : (
                    <p className="text-center text-xs">— {msg.body} —</p>
                  )}
                </li>
              ))}
            </ul>
            {(isBrand || isCreator) && (
              <ActionForm action={A.sendMessage} submitLabel="Send" submitVariant="secondary" className="mt-4">
                {hidden}
                <Textarea name="body" rows={2} required maxLength={4000} placeholder="Keep all communication here. Deals moved off-platform aren't protected by escrow." />
              </ActionForm>
            )}
          </Card>
        </div>

        {/* ---- sidebar ---- */}
        <div className="space-y-6">
          {b.status === "completed" && (isBrand || isCreator) && (
            <Card title={myReview ? "Your review" : `Review ${isBrand ? d.creatorName : d.brandName}`}>
              {myReview ? (
                <p className="text-sm">{"★".repeat(myReview.rating)} {myReview.comment}</p>
              ) : (
                <ActionForm action={A.review} submitLabel="Post review">
                  {hidden}
                  <Field label="Rating">
                    <Select name="rating" defaultValue="5">
                      {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}
                    </Select>
                  </Field>
                  <Textarea name="comment" rows={3} maxLength={1000} placeholder="How did it go?" />
                </ActionForm>
              )}
            </Card>
          )}
          <Card title="Brief">
            <p className="whitespace-pre-line text-sm">{b.brief}</p>
            <ul className="mt-3 space-y-1 text-xs text-ink-soft">
              {[...b.requirements.hashtags, ...b.requirements.mentions].length > 0 && <li>Must include: {[...b.requirements.hashtags, ...b.requirements.mentions].join(" ")}</li>}
              {b.requirements.mustShowProduct && <li>Product must be shown</li>}
              {b.requirements.minLiveDays > 0 && <li>Post stays up {b.requirements.minLiveDays} days</li>}
              {b.usageRights && <li>Usage rights included (<Pkr v={b.usageRightsFeePkr} />)</li>}
              <li>Brand review window: {b.autoReleaseDays} days</li>
            </ul>
          </Card>
          <Card title="Money trail">
            <ul className="space-y-1 text-xs">
              {d.ledger.length === 0 && <li className="text-ink-soft">No money has moved yet.</li>}
              {d.ledger.map((l) => (
                <li key={l.id} className="flex justify-between gap-2">
                  <span>{{ escrow_in: "Paid into escrow", release_creator: "Paid to creator", commission: "InfluenceLink fee (15%)", refund_brand: "Refunded to brand" }[l.type]}</span>
                  <Pkr v={l.amountPkr} />
                </li>
              ))}
            </ul>
            {d.payments.some((p) => p.provider === "simulated") && <p className="mt-2 text-xs text-amber-700">Test-mode payment (no real money).</p>}
          </Card>
          <Card title="Agreement">
            <p className="mb-2 text-xs text-ink-soft">
              Brand signed {date(b.brandSignedAt)} · Creator {b.creatorSignedAt ? `signed ${date(b.creatorSignedAt)}` : "has not signed yet"}
            </p>
            <details>
              <summary className="cursor-pointer text-sm text-brand">Read the full agreement</summary>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-relaxed">{b.contractText}</pre>
            </details>
          </Card>
        </div>
      </div>
    </Page>
  );
}
