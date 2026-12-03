import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "../db/connect";
import * as s from "../db/schema";
import { scoreAuthenticity, type AccountInput, type Platform } from "../domain/authenticity";
import { recommend, type CampaignInput, type CreatorInput } from "../domain/recommend";
import { fetchChannelStats, youtubeEnabled } from "../integrations/youtube";
import { LIMITS, isActive } from "../domain/products";
import { UserError, assert } from "./errors";

export const NICHES = [
  "Beauty", "Fashion", "Food", "Tech", "Gaming", "Fitness", "Travel", "Lifestyle",
  "Education", "Comedy", "Parenting", "Automotive", "Finance", "Home & Decor", "Health",
] as const;
export const CITIES = ["Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar", "Quetta", "Hyderabad", "Sialkot"] as const;
export const PLATFORMS = ["instagram", "tiktok", "youtube", "facebook"] as const;

// ---------- profile ----------

export const creatorProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  bio: z.string().trim().max(1000).default(""),
  city: z.string().trim().max(60),
  niches: z.array(z.enum(NICHES)).min(1, "Pick at least one niche").max(4, "Pick up to 4 niches"),
  languages: z.array(z.string().trim().min(2).max(30)).max(5).default([]),
  dedicatedRatePkr: z.coerce.number().int().min(0).max(10_000_000),
  ugcRatePkr: z.coerce.number().int().min(0).max(10_000_000),
  portfolioUrls: z.array(z.string().trim().url("Portfolio links must be full web addresses")).max(LIMITS.premium.portfolioLinks).default([]),
});

export async function updateCreatorProfile(db: DB, userId: string, input: z.input<typeof creatorProfileSchema>, now = new Date()) {
  const d = creatorProfileSchema.parse(input);
  const [cur] = await db.select({ premiumUntil: s.creatorProfiles.premiumUntil }).from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, userId));
  const max = isActive(cur?.premiumUntil, now) ? LIMITS.premium.portfolioLinks : LIMITS.free.portfolioLinks;
  assert(d.portfolioUrls.length <= max, `You can add up to ${max} portfolio links${max === LIMITS.free.portfolioLinks ? ` (${LIMITS.premium.portfolioLinks} with Creator Premium)` : ""}`);
  await db.update(s.creatorProfiles).set(d).where(eq(s.creatorProfiles.userId, userId));
}

// ---------- social accounts ----------

function newVerificationCode() {
  return `IL-${randomBytes(3).toString("hex").toUpperCase()}`;
}

/**
 * Link a YouTube channel through the API. Ownership is proven by putting the
 * creator's verification code in the channel description (checked via the API).
 */
export async function linkYoutube(db: DB, creatorId: string, channelRef: string) {
  assert(youtubeEnabled(), "YouTube linking is not configured on this server (YOUTUBE_API_KEY)");
  const stats = await fetchChannelStats(channelRef);
  assert(stats, "Channel not found. Paste the channel link or @handle.");

  const [existing] = await db
    .select()
    .from(s.socialAccounts)
    .where(and(eq(s.socialAccounts.creatorId, creatorId), eq(s.socialAccounts.platform, "youtube")));
  const [taken] = await db
    .select({ creatorId: s.socialAccounts.creatorId })
    .from(s.socialAccounts)
    .where(and(eq(s.socialAccounts.platform, "youtube"), eq(s.socialAccounts.externalId, stats.channelId)));
  assert(!taken || taken.creatorId === creatorId, "This channel is already linked to another InfluenceLink account");

  const code = existing?.verificationCode ?? newVerificationCode();
  const verified = stats.description.includes(code);

  await db.transaction(async (tx) => {
    let accountId = existing?.id;
    const values = {
      handle: stats.handle ?? stats.title,
      externalId: stats.channelId,
      url: `https://www.youtube.com/channel/${stats.channelId}`,
      dataSource: "api" as const,
      ownershipVerified: verified || (existing?.ownershipVerified ?? false),
      verificationCode: code,
      lastSyncedAt: new Date(),
    };
    if (existing) await tx.update(s.socialAccounts).set(values).where(eq(s.socialAccounts.id, existing.id));
    else [{ id: accountId }] = await tx.insert(s.socialAccounts).values({ creatorId, platform: "youtube", ...values }).returning({ id: s.socialAccounts.id });
    await tx.insert(s.metricSnapshots).values({
      socialAccountId: accountId!,
      followers: stats.followers,
      avgViews: stats.avgViews,
      avgLikes: stats.avgLikes,
      avgComments: stats.avgComments,
      postsSampled: stats.postsSampled,
      audiencePkPct: null, // country breakdown needs the creator's OAuth consent (Analytics API)
      sampleComments: stats.sampleComments,
      source: "api",
    });
  });
  await recomputeAuthenticity(db, creatorId);
  return { verified, code, title: stats.title };
}

export const selfReportSchema = z.object({
  platform: z.enum(["instagram", "tiktok", "facebook", "youtube"]),
  handle: z.string().trim().min(2).max(60).transform((h) => h.replace(/^@/, "")),
  followers: z.coerce.number().int().min(0).max(500_000_000),
  avgViews: z.coerce.number().int().min(0).max(1_000_000_000),
  avgLikes: z.coerce.number().int().min(0).max(100_000_000),
  avgComments: z.coerce.number().int().min(0).max(10_000_000),
  audiencePkPct: z.coerce.number().min(0).max(100).optional(),
  evidenceUrl: z.string().trim().url("Link to a screenshot of your insights (Google Drive, Imgur, ...)"),
  sampleComments: z.string().max(10_000).default(""),
});

const PROFILE_URL: Record<Platform, (h: string) => string> = {
  instagram: (h) => `https://www.instagram.com/${h}/`,
  tiktok: (h) => `https://www.tiktok.com/@${h}`,
  facebook: (h) => `https://www.facebook.com/${h}`,
  youtube: (h) => `https://www.youtube.com/@${h}`,
};

/** Creator enters stats from their insights screenshots. Shown as "self-reported". */
export async function addSelfReportedStats(db: DB, creatorId: string, input: z.input<typeof selfReportSchema>) {
  const d = selfReportSchema.parse(input);
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(s.socialAccounts)
      .where(and(eq(s.socialAccounts.creatorId, creatorId), eq(s.socialAccounts.platform, d.platform)));
    if (existing?.dataSource === "api") throw new UserError("This account is linked through the platform API and updates automatically");
    let accountId = existing?.id;
    if (existing) {
      const handleChanged = existing.handle.toLowerCase() !== d.handle.toLowerCase();
      await tx
        .update(s.socialAccounts)
        .set({ handle: d.handle, url: PROFILE_URL[d.platform](d.handle), lastSyncedAt: new Date(), ...(handleChanged ? { ownershipVerified: false } : {}) })
        .where(eq(s.socialAccounts.id, existing.id));
    } else {
      [{ id: accountId }] = await tx
        .insert(s.socialAccounts)
        .values({ creatorId, platform: d.platform, handle: d.handle, url: PROFILE_URL[d.platform](d.handle), dataSource: "self_reported", verificationCode: newVerificationCode(), lastSyncedAt: new Date() })
        .returning({ id: s.socialAccounts.id });
    }
    await tx.insert(s.metricSnapshots).values({
      socialAccountId: accountId!,
      followers: d.followers,
      avgViews: d.avgViews,
      avgLikes: d.avgLikes,
      avgComments: d.avgComments,
      audiencePkPct: d.audiencePkPct ?? null,
      sampleComments: d.sampleComments.split("\n").map((c) => c.trim()).filter(Boolean).slice(0, 100),
      evidenceUrl: d.evidenceUrl,
      source: "self_reported",
    });
  });
  await recomputeAuthenticity(db, creatorId);
}

// ---------- authenticity ----------

export async function recomputeAuthenticity(db: DB, creatorId: string) {
  const accounts = await db.select().from(s.socialAccounts).where(eq(s.socialAccounts.creatorId, creatorId));
  const inputs: AccountInput[] = [];
  for (const a of accounts) {
    const snaps = await db
      .select()
      .from(s.metricSnapshots)
      .where(eq(s.metricSnapshots.socialAccountId, a.id))
      .orderBy(desc(s.metricSnapshots.capturedAt))
      .limit(24);
    inputs.push({ platform: a.platform, snapshots: snaps });
  }
  const r = scoreAuthenticity(inputs);
  const serious = r.flags.some((f) => f.severity !== "low");

  // Keep a human decision while the same problems are found again: a re-check must not
  // put a cleared creator back in the queue, or un-confirm a confirmed fake.
  const [prev] = await db
    .select()
    .from(s.authenticityReports)
    .where(and(eq(s.authenticityReports.creatorId, creatorId), inArray(s.authenticityReports.reviewStatus, ["cleared", "confirmed"]), sql`${s.authenticityReports.reviewedBy} is not null`))
    .orderBy(desc(s.authenticityReports.createdAt))
    .limit(1);
  const key = (flags: { code: string; severity: string }[]) => flags.filter((f) => f.severity !== "low").map((f) => f.code).sort().join(",");
  const carried = serious && prev && key(prev.flags) === key(r.flags) ? prev : null;
  const score = !carried ? r.score : carried.reviewStatus === "cleared" ? Math.max(r.score, 75) : Math.min(r.score, 30);

  await db.transaction(async (tx) => {
    await tx
      .update(s.creatorProfiles)
      .set({ authenticityScore: inputs.length ? score : null, authenticityConfidence: r.confidence, authenticityCheckedAt: new Date() })
      .where(eq(s.creatorProfiles.userId, creatorId));
    await tx.insert(s.authenticityReports).values({
      creatorId,
      score: r.score,
      confidence: r.confidence,
      flags: r.flags,
      // Anything with a medium/high flag goes to the human review queue, unless a person already decided on these same flags.
      reviewStatus: carried ? carried.reviewStatus : serious ? "pending" : "cleared",
      reviewNote: carried ? `Same flags as before; keeping the earlier decision (${carried.reviewNote ?? ""})` : null,
      reviewedBy: carried?.reviewedBy ?? null,
    });
  });
  return { ...r, score };
}

/** Monthly re-check: refresh API-linked accounts, then re-score everyone. */
export async function refreshAllAuthenticity(db: DB): Promise<number> {
  const creators = await db.select({ id: s.creatorProfiles.userId }).from(s.creatorProfiles);
  if (youtubeEnabled()) {
    const yt = await db.select().from(s.socialAccounts).where(and(eq(s.socialAccounts.platform, "youtube"), eq(s.socialAccounts.dataSource, "api")));
    for (const a of yt) {
      try {
        const st = await fetchChannelStats(a.externalId!);
        if (!st) continue;
        await db.insert(s.metricSnapshots).values({ socialAccountId: a.id, followers: st.followers, avgViews: st.avgViews, avgLikes: st.avgLikes, avgComments: st.avgComments, postsSampled: st.postsSampled, sampleComments: st.sampleComments, source: "api" });
        await db.update(s.socialAccounts).set({ lastSyncedAt: new Date() }).where(eq(s.socialAccounts.id, a.id));
      } catch {
        /* keep going; one channel failing shouldn't stop the run */
      }
    }
  }
  for (const c of creators) await recomputeAuthenticity(db, c.id);
  return creators.length;
}

// ---------- recommendation inputs ----------

export async function loadCreatorInputs(db: DB, creatorIds?: string[]): Promise<CreatorInput[]> {
  const profiles = await db
    .select()
    .from(s.creatorProfiles)
    .where(creatorIds ? inArray(s.creatorProfiles.userId, creatorIds) : undefined);
  if (profiles.length === 0) return [];
  const ids = profiles.map((p) => p.userId);

  const accounts = await db.select().from(s.socialAccounts).where(inArray(s.socialAccounts.creatorId, ids));
  // Latest snapshot per account.
  const latest = accounts.length
    ? await db
        .selectDistinctOn([s.metricSnapshots.socialAccountId])
        .from(s.metricSnapshots)
        .where(inArray(s.metricSnapshots.socialAccountId, accounts.map((a) => a.id)))
        .orderBy(s.metricSnapshots.socialAccountId, desc(s.metricSnapshots.capturedAt))
    : [];
  const snapByAccount = new Map(latest.map((x) => [x.socialAccountId, x]));

  const done = await db
    .select({ creatorId: s.bookings.creatorId, niche: s.bookings.niche, bookingId: s.bookings.id })
    .from(s.bookings)
    .where(and(inArray(s.bookings.creatorId, ids), eq(s.bookings.status, "completed")));
  const ratings = await db
    .select({ toUserId: s.reviews.toUserId, rating: s.reviews.rating, bookingId: s.reviews.bookingId })
    .from(s.reviews)
    .where(inArray(s.reviews.toUserId, ids));
  const timeliness = await db
    .select({
      creatorId: s.bookings.creatorId,
      onTime: sql<number>`count(*) filter (where ${s.milestones.submittedAt} <= ${s.milestones.dueDate})::int`,
      total: sql<number>`count(*)::int`,
    })
    .from(s.milestones)
    .innerJoin(s.bookings, eq(s.bookings.id, s.milestones.bookingId))
    .where(and(inArray(s.bookings.creatorId, ids), eq(s.milestones.kind, "work"), sql`${s.milestones.submittedAt} is not null`, sql`${s.milestones.dueDate} is not null`))
    .groupBy(s.bookings.creatorId);
  const lost = await db
    .select({ creatorId: s.bookings.creatorId, n: sql<number>`count(*)::int` })
    .from(s.disputes)
    .innerJoin(s.bookings, eq(s.bookings.id, s.disputes.bookingId))
    .where(and(inArray(s.bookings.creatorId, ids), eq(s.disputes.status, "resolved"), sql`${s.disputes.creatorPct} < 50`))
    .groupBy(s.bookings.creatorId);

  const nicheOfBooking = new Map(done.map((d) => [d.bookingId, d.niche]));
  const now = Date.now();
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

  return profiles.map((p) => {
    const accs = accounts.filter((a) => a.creatorId === p.userId);
    const snaps = accs.map((a) => ({ a, snap: snapByAccount.get(a.id) })).filter((x) => x.snap);
    const accountInputs: AccountInput[] = snaps.map(({ a, snap }) => ({ platform: a.platform, snapshots: [snap!] }));
    const engagementIndex = scoreAuthenticity(accountInputs).engagementIndex;
    const pk = snaps.map((x) => x.snap!.audiencePkPct).filter((v): v is number => v != null);
    const myDone = done.filter((d) => d.creatorId === p.userId);
    const myRatings = ratings.filter((r) => r.toUserId === p.userId);
    const t = timeliness.find((x) => x.creatorId === p.userId);
    return {
      id: p.userId,
      niches: p.niches,
      city: p.city,
      dedicatedRatePkr: p.dedicatedRatePkr,
      ugcRatePkr: p.ugcRatePkr,
      platforms: accs.map((a) => a.platform),
      authenticityScore: p.authenticityScore,
      engagementIndex,
      audiencePkPct: avg(pk),
      completedBookings: myDone.length,
      // niche matching for track record is per booking; filled per campaign in recommendForCampaign
      completedInNiche: 0,
      avgRating: avg(myRatings.map((r) => r.rating)),
      avgRatingInNiche: null,
      onTimeRate: t && t.total > 0 ? Number(t.onTime) / Number(t.total) : null,
      disputesLost: Number(lost.find((x) => x.creatorId === p.userId)?.n ?? 0),
      featured: p.featuredUntil != null && p.featuredUntil.getTime() > now,
      // carried for per-niche calculation
      _done: myDone.map((d) => d.bookingId),
      _ratings: myRatings,
      _nicheOf: nicheOfBooking,
    } as CreatorInput & { _done: string[]; _ratings: typeof myRatings; _nicheOf: Map<string, string | null> };
  });
}

export async function recommendForCampaign(db: DB, campaign: CampaignInput, limit = 20) {
  const inputs = (await loadCreatorInputs(db)) as (CreatorInput & { _done: string[]; _ratings: { rating: number; bookingId: string }[]; _nicheOf: Map<string, string | null> })[];
  const same = (n: string | null | undefined) => (n ?? "").toLowerCase() === campaign.niche.toLowerCase();
  const prepared: CreatorInput[] = inputs.map(({ _done, _ratings, _nicheOf, ...c }) => {
    const nicheBookings = _done.filter((id) => same(_nicheOf.get(id)));
    const nicheRatings = _ratings.filter((r) => nicheBookings.includes(r.bookingId)).map((r) => r.rating);
    return {
      ...c,
      completedInNiche: nicheBookings.length,
      avgRatingInNiche: nicheRatings.length ? nicheRatings.reduce((a, b) => a + b, 0) / nicheRatings.length : null,
    };
  });
  return recommend(campaign, prepared, limit);
}

// ---------- admin review ----------

/**
 * Human decision on an authenticity report.
 *  - cleared: the flags were false alarms → score raised to at least 75.
 *  - confirmed: fake engagement confirmed → score capped at 30, which removes the
 *    creator from recommendations (they stay searchable with a warning).
 */
export async function reviewAuthenticityReport(db: DB, adminId: string, reportId: string, decision: "cleared" | "confirmed", note: string) {
  assert(note.trim().length >= 5, "Add a short note explaining the decision");
  await db.transaction(async (tx) => {
    const [r] = await tx
      .update(s.authenticityReports)
      .set({ reviewStatus: decision, reviewNote: note.trim(), reviewedBy: adminId })
      .where(and(eq(s.authenticityReports.id, reportId), eq(s.authenticityReports.reviewStatus, "pending")))
      .returning();
    assert(r, "Report already reviewed");
    const score = decision === "cleared" ? Math.max(r.score, 75) : Math.min(r.score, 30);
    await tx.update(s.creatorProfiles).set({ authenticityScore: score, authenticityCheckedAt: new Date() }).where(eq(s.creatorProfiles.userId, r.creatorId));
  });
}

/** Admin confirms the verification code appears in the creator's bio (non-API platforms). */
export async function markOwnershipVerified(db: DB, accountId: string) {
  const [row] = await db.update(s.socialAccounts).set({ ownershipVerified: true }).where(eq(s.socialAccounts.id, accountId)).returning({ id: s.socialAccounts.id });
  assert(row, "Account not found");
}

export const campaignSchema = z.object({
  title: z.string().trim().min(3).max(120),
  niche: z.enum(NICHES),
  type: z.enum(["ugc", "dedicated"]),
  platform: z.enum(PLATFORMS).optional().or(z.literal("").transform(() => undefined)),
  city: z.string().trim().max(60).optional().or(z.literal("").transform(() => undefined)),
  budgetPkr: z.coerce.number().int().min(500).max(10_000_000),
  brief: z.string().trim().max(4000).default(""),
});

export async function createCampaign(db: DB, brandId: string, input: z.input<typeof campaignSchema>, now = new Date()) {
  const d = campaignSchema.parse(input);
  const [bp] = await db.select({ premiumUntil: s.brandProfiles.premiumUntil }).from(s.brandProfiles).where(eq(s.brandProfiles.userId, brandId));
  if (!isActive(bp?.premiumUntil, now)) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.campaigns).where(eq(s.campaigns.brandId, brandId));
    assert(Number(n) < LIMITS.free.campaigns, `Free accounts can create ${LIMITS.free.campaigns} campaigns. Upgrade to Brand Premium for unlimited campaigns.`);
  }
  const [c] = await db
    .insert(s.campaigns)
    .values({ brandId, title: d.title, niche: d.niche, type: d.type, platform: d.platform ?? null, city: d.city ?? null, budgetPkr: d.budgetPkr, brief: d.brief })
    .returning({ id: s.campaigns.id });
  return c.id;
}
