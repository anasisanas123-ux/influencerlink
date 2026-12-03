import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema as s } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { recommendForCampaign } from "@/lib/services/creators";
import { brandIsPremium } from "@/lib/services/purchases";
import { LIMITS } from "@/lib/domain/products";
import { creatorCardsByIds } from "@/lib/services/queries";
import { WEIGHTS } from "@/lib/domain/recommend";
import { CreatorCard } from "@/components/creator-card";
import Link from "next/link";
import { Badge, ButtonLink, Empty, Notice, PLATFORM_LABEL, Page, Pkr } from "@/components/ui";

const PART_LABEL: Record<keyof typeof WEIGHTS, string> = {
  niche: "Niche fit",
  budget: "Budget",
  audience: "Audience",
  engagement: "Engagement",
  reliability: "Reliability",
};

export default async function CampaignPage({ params }: PageProps<"/brand/campaigns/[id]">) {
  const u = await requireUser("brand");
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const db = await getDb();
  const [c] = await db.select().from(s.campaigns).where(eq(s.campaigns.id, id));
  if (!c || c.brandId !== u.id) notFound();

  const all = await recommendForCampaign(db, { niche: c.niche, type: c.type, platform: c.platform, city: c.city, budgetPkr: c.budgetPkr }, LIMITS.premium.recommendations);
  const premium = await brandIsPremium(db, u.id);
  const recs = premium ? all : all.slice(0, LIMITS.free.recommendations);
  const hiddenCount = all.length - recs.length;
  const cards = await creatorCardsByIds(db, recs.map((r) => r.creatorId));
  const byId = new Map(cards.map((x) => [x.userId, x]));

  return (
    <Page
      title={c.title}
      subtitle={
        <>
          {c.niche} · {c.type === "ugc" ? "UGC" : "Dedicated post"} · {c.platform ? PLATFORM_LABEL[c.platform] : "any platform"} · {c.city ?? "nationwide"} · budget <Pkr v={c.budgetPkr} />
        </>
      }
    >
      <p className="mb-4 text-sm text-ink-soft">
        Ranked by niche fit and past results in {c.niche} ({WEIGHTS.niche * 100}%), budget ({WEIGHTS.budget * 100}%), audience location ({WEIGHTS.audience * 100}%),
        engagement quality ({WEIGHTS.engagement * 100}%) and reliability ({WEIGHTS.reliability * 100}%). Accounts flagged as high-risk are left out. Featured listings never outrank a better match.
      </p>
      {recs.length === 0 ? (
        <Empty>No creators match this campaign yet. Try a wider city, another platform, or a higher budget.</Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {recs.map((r, i) => {
            const card = byId.get(r.creatorId);
            if (!card) return null;
            return (
              <div key={r.creatorId} className="space-y-2">
                <CreatorCard
                  c={card}
                  extra={
                    <div className="mt-4 border-t border-line pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold">#{i + 1} · Match {r.score}/100</span>
                      </div>
                      <div className="mt-2 grid grid-cols-5 gap-1">
                        {(Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).map((k) => (
                          <div key={k} title={`${PART_LABEL[k]}: ${Math.round(r.parts[k] * 100)}%`}>
                            <div className="h-1.5 rounded bg-line">
                              <div className="h-1.5 rounded bg-brand" style={{ width: `${Math.round(r.parts[k] * 100)}%` }} />
                            </div>
                            <div className="mt-1 text-[10px] text-ink-soft">{PART_LABEL[k]}</div>
                          </div>
                        ))}
                      </div>
                      <ul className="mt-2 space-y-0.5 text-xs">
                        {r.reasons.map((x) => <li key={x} className="text-emerald-800">✓ {x}</li>)}
                        {r.warnings.map((x) => <li key={x} className="text-amber-800">! {x}</li>)}
                      </ul>
                    </div>
                  }
                />
                <div className="flex justify-end">
                  <ButtonLink href={`/bookings/new?creator=${r.creatorId}&campaign=${c.id}`} variant="secondary">
                    Book {card.displayName}
                  </ButtonLink>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {hiddenCount > 0 && (
        <div className="mt-6">
          <Notice tone="info">
            {hiddenCount} more matching creator{hiddenCount === 1 ? "" : "s"} available with Brand Premium (top {LIMITS.premium.recommendations} instead of top {LIMITS.free.recommendations}).{" "}
            <Link href="/upgrade" className="font-medium underline">Upgrade</Link>
          </Notice>
        </div>
      )}
      {recs.some((r) => r.warnings.length) && (
        <p className="mt-6 text-xs text-ink-soft">
          <Badge tone="warn">!</Badge> Warnings don&apos;t exclude a creator; they&apos;re things to check before booking.
        </p>
      )}
    </Page>
  );
}
