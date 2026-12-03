import { notFound } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { getCreator, getSnapshotHistory } from "@/lib/services/queries";
import { engagementRate } from "@/lib/domain/authenticity";
import { AuthenticityBadge, Badge, ButtonLink, Card, Empty, PLATFORM_LABEL, Page, Pkr, compact, date } from "@/components/ui";
import { FollowerSparkline } from "@/components/sparkline";

export default async function CreatorProfile({ params }: PageProps<"/creators/[id]">) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const db = await getDb();
  const c = await getCreator(db, id);
  if (!c) notFound();
  const viewer = await getCurrentUser();
  const histories = await Promise.all(c.accounts.map((a) => getSnapshotHistory(db, a.id)));

  return (
    <Page
      title={c.premium ? `${c.displayName} · Pro` : c.displayName}
      subtitle={`${c.city} · ${c.niches.join(", ")} · ${c.completed} completed booking${c.completed === 1 ? "" : "s"}`}
      actions={viewer?.role === "brand" ? <ButtonLink href={`/bookings/new?creator=${c.userId}`}>Book {c.displayName}</ButtonLink> : !viewer ? <ButtonLink href="/signup?role=brand">Sign up to book</ButtonLink> : null}
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="About">
            <p className="whitespace-pre-line text-sm">{c.bio || "No bio yet."}</p>
            <div className="mt-4 flex gap-6 text-sm">
              <div>Dedicated post: <Pkr v={c.dedicatedRatePkr} className="font-semibold" /></div>
              <div>UGC video: <Pkr v={c.ugcRatePkr} className="font-semibold" /></div>
            </div>
            {c.portfolioUrls.length > 0 && (
              <ul className="mt-4 list-inside list-disc text-sm">
                {c.portfolioUrls.map((u) => (
                  <li key={u}><a href={u} target="_blank" rel="noopener noreferrer nofollow" className="text-brand hover:underline">{u}</a></li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Accounts">
            <div className="divide-y divide-line">
              {c.accounts.map((a, i) => {
                const er = a.latest ? engagementRate(a.platform, { ...a.latest, sampleComments: [] }) : null;
                return (
                  <div key={a.id} className="flex flex-wrap items-center gap-4 py-3 text-sm">
                    <div className="w-40">
                      <div className="font-medium">{PLATFORM_LABEL[a.platform]}</div>
                      <div className="text-xs text-ink-soft">@{a.handle}</div>
                    </div>
                    {a.latest ? (
                      <>
                        <div><div className="font-semibold">{compact(a.latest.followers)}</div><div className="text-xs text-ink-soft">followers</div></div>
                        <div><div className="font-semibold">{a.latest.avgViews != null ? compact(a.latest.avgViews) : "—"}</div><div className="text-xs text-ink-soft">avg views</div></div>
                        <div><div className="font-semibold">{er != null ? `${(er * 100).toFixed(1)}%` : "—"}</div><div className="text-xs text-ink-soft">engagement</div></div>
                        <div><div className="font-semibold">{a.latest.audiencePkPct != null ? `${Math.round(a.latest.audiencePkPct)}%` : "—"}</div><div className="text-xs text-ink-soft">audience in PK</div></div>
                        <FollowerSparkline points={histories[i]} />
                      </>
                    ) : (
                      <span className="text-ink-soft">No stats yet</span>
                    )}
                    <div className="ml-auto flex gap-1.5">
                      {a.ownershipVerified && <Badge tone="good">Verified owner</Badge>}
                      <Badge>{a.dataSource === "api" ? "Live data" : a.dataSource === "demo" ? "Demo data" : "Self-reported"}</Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card title="Reviews from brands">
            {c.reviews.length === 0 ? (
              <Empty>No reviews yet.</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {c.reviews.map((r, i) => (
                  <li key={i} className="py-3 text-sm">
                    <div className="flex justify-between"><strong>{r.from}</strong><span className="text-amber-600">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span></div>
                    {r.comment && <p className="mt-1 text-ink-soft">{r.comment}</p>}
                    <div className="mt-1 text-xs text-ink-soft">{date(r.createdAt)}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card title="Authenticity check">
          <AuthenticityBadge score={c.authenticityScore} confidence={c.authenticityConfidence} />
          {c.report && c.report.flags.length > 0 ? (
            <ul className="mt-4 space-y-2 text-sm">
              {c.report.flags.map((f, i) => (
                <li key={i}>
                  <Badge tone={f.severity === "high" ? "bad" : f.severity === "medium" ? "warn" : "none"}>{f.severity}</Badge>{" "}
                  {f.detail}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-ink-soft">No warning signs found.</p>
          )}
          {c.report?.reviewStatus === "cleared" && c.report.reviewedBy && <p className="mt-3 text-sm text-emerald-700">Reviewed and cleared by the InfluenceLink team.</p>}
          <p className="mt-4 text-xs text-ink-soft">
            Checks follower growth, engagement against typical rates for this size, likes per view, comment quality and audience location.
            These are indicators, not proof. Last checked {date(c.authenticityCheckedAt)}.
          </p>
        </Card>
      </div>
    </Page>
  );
}
