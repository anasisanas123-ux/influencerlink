import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema as s } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getCreator } from "@/lib/services/queries";
import { AuthenticityBadge, Card, Notice, Page } from "@/components/ui";
import { BookingForm } from "./booking-form";

/** Two weeks from today (request time). */
function defaultDeliveryDate() {
  return new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
}

export const metadata = { title: "Book a creator" };

export default async function NewBooking({ searchParams }: PageProps<"/bookings/new">) {
  const u = await requireUser("brand");
  const sp = await searchParams;
  const creatorId = typeof sp.creator === "string" ? sp.creator : "";
  const campaignId = typeof sp.campaign === "string" ? sp.campaign : undefined;
  if (!z.string().uuid().safeParse(creatorId).success) notFound();
  const db = await getDb();
  const c = await getCreator(db, creatorId);
  if (!c) notFound();
  const campaign =
    campaignId && z.string().uuid().safeParse(campaignId).success
      ? (await db.select().from(s.campaigns).where(eq(s.campaigns.id, campaignId)))[0]
      : undefined;
  const ownCampaign = campaign && campaign.brandId === u.id ? campaign : undefined;
  const deliverBy = defaultDeliveryDate();

  return (
    <Page title={`Book ${c.displayName}`} subtitle={<>Authenticity: <AuthenticityBadge score={c.authenticityScore} confidence={c.authenticityConfidence} /></>}>
      {c.authenticityScore != null && c.authenticityScore < 75 && (
        <div className="mb-4">
          <Notice tone="warn">This creator has some suspicious-engagement signals. Check their profile before booking.</Notice>
        </div>
      )}
      {c.accounts.length === 0 ? (
        <Notice tone="warn">This creator hasn&apos;t linked any social accounts yet, so they can only be booked once they do.</Notice>
      ) : (
        <Card className="max-w-3xl">
          <BookingForm
            creatorId={c.userId}
            creatorName={c.displayName}
            campaignId={ownCampaign?.id}
            platforms={c.accounts.map((a) => a.platform)}
            niches={c.niches.length ? c.niches : ["Lifestyle"]}
            defaultNiche={ownCampaign?.niche}
            defaultType={ownCampaign?.type ?? "dedicated"}
            dedicatedRatePkr={c.dedicatedRatePkr}
            ugcRatePkr={c.ugcRatePkr}
            defaultDeliverBy={deliverBy}
            defaultTitle={ownCampaign?.title}
            defaultBrief={ownCampaign?.brief}
          />
        </Card>
      )}
    </Page>
  );
}
