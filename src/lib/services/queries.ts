/** Read-only queries used by pages. */
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DB } from "../db/connect";
import * as s from "../db/schema";
import type { Platform } from "../domain/authenticity";

export type CreatorCard = Awaited<ReturnType<typeof searchCreators>>[number];

export async function searchCreators(
  db: DB,
  f: { q?: string; niche?: string; city?: string; platform?: Platform; maxPrice?: number; type?: "ugc" | "dedicated" },
) {
  const conds = [];
  if (f.q) conds.push(or(ilike(s.creatorProfiles.displayName, `%${f.q}%`), ilike(s.creatorProfiles.bio, `%${f.q}%`)));
  if (f.niche) conds.push(sql`${f.niche} = any(${s.creatorProfiles.niches})`);
  if (f.city) conds.push(eq(s.creatorProfiles.city, f.city));
  if (f.maxPrice) conds.push(sql`${f.type === "ugc" ? s.creatorProfiles.ugcRatePkr : s.creatorProfiles.dedicatedRatePkr} <= ${f.maxPrice}`);
  if (f.platform)
    conds.push(sql`exists (select 1 from ${s.socialAccounts} sa where sa.creator_id = ${s.creatorProfiles.userId} and sa.platform = ${f.platform})`);

  const rows = await db
    .select()
    .from(s.creatorProfiles)
    .where(conds.length ? and(...conds) : undefined)
    // Featured first (clearly labelled), then authenticity; unknown scores last.
    .orderBy(
      sql`(${s.creatorProfiles.featuredUntil} > now()) desc nulls last`,
      sql`${s.creatorProfiles.authenticityScore} desc nulls last`,
    )
    .limit(60);
  return withAccounts(db, rows);
}

export async function creatorCardsByIds(db: DB, ids: string[]) {
  if (ids.length === 0) return [];
  return withAccounts(db, await db.select().from(s.creatorProfiles).where(inArray(s.creatorProfiles.userId, ids)));
}

async function withAccounts(db: DB, rows: (typeof s.creatorProfiles.$inferSelect)[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.userId);
  const accounts = await db.select().from(s.socialAccounts).where(inArray(s.socialAccounts.creatorId, ids));
  const snaps = accounts.length
    ? await db
        .selectDistinctOn([s.metricSnapshots.socialAccountId])
        .from(s.metricSnapshots)
        .where(inArray(s.metricSnapshots.socialAccountId, accounts.map((a) => a.id)))
        .orderBy(s.metricSnapshots.socialAccountId, desc(s.metricSnapshots.capturedAt))
    : [];
  const ratings = await db
    .select({ to: s.reviews.toUserId, avg: sql<number>`avg(${s.reviews.rating})::float`, n: sql<number>`count(*)::int` })
    .from(s.reviews)
    .where(inArray(s.reviews.toUserId, ids))
    .groupBy(s.reviews.toUserId);
  const now = Date.now();
  return rows.map((r) => ({
    ...r,
    featured: r.featuredUntil != null && r.featuredUntil.getTime() > now,
    premium: r.premiumUntil != null && r.premiumUntil.getTime() > now,
    accounts: accounts
      .filter((a) => a.creatorId === r.userId)
      .map((a) => ({ ...a, latest: snaps.find((x) => x.socialAccountId === a.id) ?? null })),
    rating: ratings.find((x) => x.to === r.userId) ?? null,
  }));
}

export async function getCreator(db: DB, id: string) {
  const [p] = await db.select().from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, id));
  if (!p) return null;
  const [card] = await withAccounts(db, [p]);
  const [report] = await db
    .select()
    .from(s.authenticityReports)
    .where(eq(s.authenticityReports.creatorId, id))
    .orderBy(desc(s.authenticityReports.createdAt))
    .limit(1);
  const reviews = await db
    .select({ rating: s.reviews.rating, comment: s.reviews.comment, createdAt: s.reviews.createdAt, from: s.brandProfiles.companyName })
    .from(s.reviews)
    .innerJoin(s.brandProfiles, eq(s.brandProfiles.userId, s.reviews.fromUserId))
    .where(eq(s.reviews.toUserId, id))
    .orderBy(desc(s.reviews.createdAt))
    .limit(20);
  const [{ completed }] = await db
    .select({ completed: sql<number>`count(*)::int` })
    .from(s.bookings)
    .where(and(eq(s.bookings.creatorId, id), eq(s.bookings.status, "completed")));
  return { ...card, report: report ?? null, reviews, completed: Number(completed) };
}

export async function getSnapshotHistory(db: DB, accountId: string) {
  return db
    .select({ capturedAt: s.metricSnapshots.capturedAt, followers: s.metricSnapshots.followers })
    .from(s.metricSnapshots)
    .where(eq(s.metricSnapshots.socialAccountId, accountId))
    .orderBy(asc(s.metricSnapshots.capturedAt))
    .limit(52);
}

const brandP = alias(s.brandProfiles, "bp");
const creatorP = alias(s.creatorProfiles, "cp");

export async function listBookings(db: DB, where: { brandId?: string; creatorId?: string }) {
  return db
    .select({
      id: s.bookings.id,
      title: s.bookings.title,
      status: s.bookings.status,
      type: s.bookings.type,
      platform: s.bookings.platform,
      createdAt: s.bookings.createdAt,
      brandName: brandP.companyName,
      creatorName: creatorP.displayName,
      total: sql<number>`(select coalesce(sum(m.amount_pkr),0)::int from ${s.milestones} m where m.booking_id = ${s.bookings.id})`,
      needsAction: sql<number>`(select count(*)::int from ${s.milestones} m where m.booking_id = ${s.bookings.id} and m.status in ('submitted','revision_requested','disputed'))`,
    })
    .from(s.bookings)
    .innerJoin(brandP, eq(brandP.userId, s.bookings.brandId))
    .innerJoin(creatorP, eq(creatorP.userId, s.bookings.creatorId))
    .where(where.brandId ? eq(s.bookings.brandId, where.brandId) : where.creatorId ? eq(s.bookings.creatorId, where.creatorId) : undefined)
    .orderBy(desc(s.bookings.createdAt))
    .limit(100);
}

export async function getBookingDetail(db: DB, id: string) {
  const [row] = await db
    .select({ b: s.bookings, brandName: brandP.companyName, creatorName: creatorP.displayName })
    .from(s.bookings)
    .innerJoin(brandP, eq(brandP.userId, s.bookings.brandId))
    .innerJoin(creatorP, eq(creatorP.userId, s.bookings.creatorId))
    .where(eq(s.bookings.id, id));
  if (!row) return null;
  const milestones = await db.select().from(s.milestones).where(eq(s.milestones.bookingId, id)).orderBy(asc(s.milestones.seq));
  const submissions = milestones.length
    ? await db
        .select()
        .from(s.submissions)
        .where(inArray(s.submissions.milestoneId, milestones.map((m) => m.id)))
        .orderBy(desc(s.submissions.createdAt))
    : [];
  const msgs = await db
    .select({ id: s.messages.id, body: s.messages.body, createdAt: s.messages.createdAt, senderId: s.messages.senderId, senderName: s.users.name })
    .from(s.messages)
    .leftJoin(s.users, eq(s.users.id, s.messages.senderId))
    .where(eq(s.messages.bookingId, id))
    .orderBy(asc(s.messages.createdAt));
  const ledger = await db.select().from(s.ledgerEntries).where(eq(s.ledgerEntries.bookingId, id)).orderBy(asc(s.ledgerEntries.createdAt));
  const disputes = await db.select().from(s.disputes).where(eq(s.disputes.bookingId, id)).orderBy(desc(s.disputes.createdAt));
  const reviews = await db.select().from(s.reviews).where(eq(s.reviews.bookingId, id));
  const payments = await db.select().from(s.payments).where(eq(s.payments.bookingId, id)).orderBy(desc(s.payments.createdAt));
  return { ...row, milestones, submissions, messages: msgs, ledger, disputes, reviews, payments, fetchedAt: new Date() };
}

export async function listCampaigns(db: DB, brandId: string) {
  return db.select().from(s.campaigns).where(eq(s.campaigns.brandId, brandId)).orderBy(desc(s.campaigns.createdAt));
}

export async function adminQueues(db: DB) {
  const disputes = await db
    .select({ d: s.disputes, title: s.bookings.title, milestone: s.milestones.title, amountPkr: s.milestones.amountPkr, openedByName: s.users.name, brandPremiumUntil: s.brandProfiles.premiumUntil })
    .from(s.disputes)
    .innerJoin(s.bookings, eq(s.bookings.id, s.disputes.bookingId))
    .innerJoin(s.brandProfiles, eq(s.brandProfiles.userId, s.bookings.brandId))
    .innerJoin(s.milestones, eq(s.milestones.id, s.disputes.milestoneId))
    .innerJoin(s.users, eq(s.users.id, s.disputes.openedBy))
    .where(eq(s.disputes.status, "open"))
    .orderBy(asc(s.disputes.createdAt));
  // Latest report per creator that still needs a human decision.
  const reports = await db
    .selectDistinctOn([s.authenticityReports.creatorId], { r: s.authenticityReports, name: s.creatorProfiles.displayName })
    .from(s.authenticityReports)
    .innerJoin(s.creatorProfiles, eq(s.creatorProfiles.userId, s.authenticityReports.creatorId))
    .orderBy(s.authenticityReports.creatorId, desc(s.authenticityReports.createdAt));
  const forcedSubmissions = await db
    .select({ sub: s.submissions, bookingId: s.milestones.bookingId, milestone: s.milestones.title, status: s.milestones.status })
    .from(s.submissions)
    .innerJoin(s.milestones, eq(s.milestones.id, s.submissions.milestoneId))
    .where(and(eq(s.submissions.checkStatus, "fail"), eq(s.milestones.status, "submitted")))
    .orderBy(desc(s.submissions.createdAt))
    .limit(50);
  const payouts = await db
    .select({ p: s.payouts, name: s.creatorProfiles.displayName, premiumUntil: s.creatorProfiles.premiumUntil })
    .from(s.payouts)
    .innerJoin(s.creatorProfiles, eq(s.creatorProfiles.userId, s.payouts.creatorId))
    .where(eq(s.payouts.status, "requested"))
    .orderBy(asc(s.payouts.createdAt));
  const unverified = await db
    .select({ a: s.socialAccounts, name: s.creatorProfiles.displayName })
    .from(s.socialAccounts)
    .innerJoin(s.creatorProfiles, eq(s.creatorProfiles.userId, s.socialAccounts.creatorId))
    .where(eq(s.socialAccounts.ownershipVerified, false))
    .limit(50);
  const [totals] = await db
    .select({
      held: sql<number>`coalesce(sum(case when ${s.ledgerEntries.type} = 'escrow_in' then ${s.ledgerEntries.amountPkr} else -${s.ledgerEntries.amountPkr} end),0)::int`,
      commission: sql<number>`coalesce(sum(case when ${s.ledgerEntries.type} = 'commission' then ${s.ledgerEntries.amountPkr} else 0 end),0)::int`,
      gmv: sql<number>`coalesce(sum(case when ${s.ledgerEntries.type} = 'escrow_in' then ${s.ledgerEntries.amountPkr} else 0 end),0)::int`,
      refundsOwed: sql<number>`coalesce(sum(case when ${s.ledgerEntries.type} = 'refund_brand' then ${s.ledgerEntries.amountPkr} else 0 end),0)::int`,
    })
    .from(s.ledgerEntries);
  // Premium accounts are handled first; otherwise oldest first (queries already sort by age).
  const now = Date.now();
  const first = (until: Date | null) => (until != null && until.getTime() > now ? 0 : 1);
  const [{ subscriptions }] = await db
    .select({ subscriptions: sql<number>`coalesce(sum(${s.purchases.amountPkr}),0)::int` })
    .from(s.purchases)
    .where(eq(s.purchases.status, "succeeded"));
  return {
    disputes: disputes.map((x) => ({ ...x, priority: first(x.brandPremiumUntil) === 0 })).sort((a, b) => Number(b.priority) - Number(a.priority)),
    reports: reports.filter((x) => x.r.reviewStatus === "pending"),
    forcedSubmissions,
    payouts: payouts.map((x) => ({ ...x, priority: first(x.premiumUntil) === 0 })).sort((a, b) => Number(b.priority) - Number(a.priority)),
    unverified,
    totals: { ...totals, subscriptions: Number(subscriptions) },
  };
}

// ---------- inbox ----------

/** Every booking conversation the user is part of, newest activity first. */
export async function inbox(db: DB, userId: string) {
  return db
    .select({
      bookingId: s.bookings.id,
      title: s.bookings.title,
      status: s.bookings.status,
      brandId: s.bookings.brandId,
      brandName: brandP.companyName,
      creatorName: creatorP.displayName,
      lastBody: sql<string>`(select m.body from ${s.messages} m where m.booking_id = ${s.bookings.id} order by m.created_at desc limit 1)`,
      lastAt: sql<Date>`(select max(m.created_at) from ${s.messages} m where m.booking_id = ${s.bookings.id})`.mapWith((v) => (v ? new Date(v) : null)),
      lastFromSystem: sql<boolean>`(select m.sender_id is null from ${s.messages} m where m.booking_id = ${s.bookings.id} order by m.created_at desc limit 1)`,
      count: sql<number>`(select count(*)::int from ${s.messages} m where m.booking_id = ${s.bookings.id} and m.sender_id is not null)`,
    })
    .from(s.bookings)
    .innerJoin(brandP, eq(brandP.userId, s.bookings.brandId))
    .innerJoin(creatorP, eq(creatorP.userId, s.bookings.creatorId))
    .where(or(eq(s.bookings.brandId, userId), eq(s.bookings.creatorId, userId)))
    .orderBy(sql`(select max(m.created_at) from ${s.messages} m where m.booking_id = ${s.bookings.id}) desc nulls last`)
    .limit(100);
}

// ---------- money history ----------

const LEDGER_LABEL = {
  escrow_in: "Paid into escrow",
  release_creator: "Released to creator",
  commission: "InfluenceLink fee (15%)",
  refund_brand: "Refund to brand",
} as const;

export async function creatorEarnings(db: DB, creatorId: string) {
  const releases = await db
    .select({ id: s.ledgerEntries.id, at: s.ledgerEntries.createdAt, amountPkr: s.ledgerEntries.amountPkr, bookingId: s.bookings.id, title: s.bookings.title, brandName: brandP.companyName, milestone: s.milestones.title })
    .from(s.ledgerEntries)
    .innerJoin(s.bookings, eq(s.bookings.id, s.ledgerEntries.bookingId))
    .innerJoin(brandP, eq(brandP.userId, s.bookings.brandId))
    .leftJoin(s.milestones, eq(s.milestones.id, s.ledgerEntries.milestoneId))
    .where(and(eq(s.bookings.creatorId, creatorId), eq(s.ledgerEntries.type, "release_creator")))
    .orderBy(desc(s.ledgerEntries.createdAt))
    .limit(200);
  const payouts = await db.select().from(s.payouts).where(eq(s.payouts.creatorId, creatorId)).orderBy(desc(s.payouts.createdAt)).limit(100);
  // Earnings per month (last 6 months with activity)
  const monthly = new Map<string, number>();
  for (const r of releases) {
    const k = r.at.toISOString().slice(0, 7);
    monthly.set(k, (monthly.get(k) ?? 0) + r.amountPkr);
  }
  return { releases, payouts, monthly: [...monthly.entries()].sort().slice(-6) };
}

export async function brandPayments(db: DB, brandId: string) {
  const ledger = await db
    .select({ id: s.ledgerEntries.id, at: s.ledgerEntries.createdAt, type: s.ledgerEntries.type, amountPkr: s.ledgerEntries.amountPkr, bookingId: s.bookings.id, title: s.bookings.title, creatorName: creatorP.displayName })
    .from(s.ledgerEntries)
    .innerJoin(s.bookings, eq(s.bookings.id, s.ledgerEntries.bookingId))
    .innerJoin(creatorP, eq(creatorP.userId, s.bookings.creatorId))
    .where(and(eq(s.bookings.brandId, brandId), inArray(s.ledgerEntries.type, ["escrow_in", "refund_brand"])))
    .orderBy(desc(s.ledgerEntries.createdAt))
    .limit(200);
  const purchases = await db.select().from(s.purchases).where(and(eq(s.purchases.userId, brandId), eq(s.purchases.status, "succeeded"))).orderBy(desc(s.purchases.completedAt));
  const [held] = await db
    .select({ v: sql<number>`coalesce(sum(case when ${s.ledgerEntries.type} = 'escrow_in' then ${s.ledgerEntries.amountPkr} else -${s.ledgerEntries.amountPkr} end),0)::int` })
    .from(s.ledgerEntries)
    .innerJoin(s.bookings, eq(s.bookings.id, s.ledgerEntries.bookingId))
    .where(eq(s.bookings.brandId, brandId));
  const paidIn = ledger.filter((l) => l.type === "escrow_in").reduce((a, l) => a + l.amountPkr, 0);
  const refunded = ledger.filter((l) => l.type === "refund_brand").reduce((a, l) => a + l.amountPkr, 0);
  return { ledger, purchases, totals: { paidIn, refunded, held: Number(held.v), extras: purchases.reduce((a, p) => a + p.amountPkr, 0) } };
}

export { LEDGER_LABEL };

// ---------- public brand page ----------

export async function getBrand(db: DB, id: string) {
  const [b] = await db.select().from(s.brandProfiles).where(eq(s.brandProfiles.userId, id));
  if (!b) return null;
  const reviews = await db
    .select({ rating: s.reviews.rating, comment: s.reviews.comment, createdAt: s.reviews.createdAt, from: s.creatorProfiles.displayName, fromId: s.creatorProfiles.userId })
    .from(s.reviews)
    .innerJoin(s.creatorProfiles, eq(s.creatorProfiles.userId, s.reviews.fromUserId))
    .where(eq(s.reviews.toUserId, id))
    .orderBy(desc(s.reviews.createdAt))
    .limit(30);
  const [stats] = await db
    .select({
      completed: sql<number>`count(*) filter (where ${s.bookings.status} = 'completed')::int`,
      active: sql<number>`count(*) filter (where ${s.bookings.status} = 'in_progress')::int`,
      creators: sql<number>`count(distinct ${s.bookings.creatorId}) filter (where ${s.bookings.status} in ('completed','in_progress'))::int`,
    })
    .from(s.bookings)
    .where(eq(s.bookings.brandId, id));
  const [disputes] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(s.disputes)
    .innerJoin(s.bookings, eq(s.bookings.id, s.disputes.bookingId))
    .where(eq(s.bookings.brandId, id));
  const worked = await db
    .selectDistinct({ id: s.creatorProfiles.userId, name: s.creatorProfiles.displayName })
    .from(s.bookings)
    .innerJoin(s.creatorProfiles, eq(s.creatorProfiles.userId, s.bookings.creatorId))
    .where(and(eq(s.bookings.brandId, id), eq(s.bookings.status, "completed")))
    .limit(12);
  const avg = reviews.length ? reviews.reduce((a, r) => a + r.rating, 0) / reviews.length : null;
  const premium = b.premiumUntil != null && b.premiumUntil.getTime() > Date.now();
  return { ...b, premium, reviews, avg, worked, stats: { completed: Number(stats.completed), active: Number(stats.active), creators: Number(stats.creators), disputes: Number(disputes.n) } };
}

// ---------- admin lists ----------

export async function adminUsers(db: DB, f: { q?: string; role?: "brand" | "creator" | "admin" }) {
  const conds = [];
  if (f.role) conds.push(eq(s.users.role, f.role));
  if (f.q) conds.push(or(ilike(s.users.name, `%${f.q}%`), ilike(s.users.email, `%${f.q}%`), ilike(brandP.companyName, `%${f.q}%`), ilike(creatorP.displayName, `%${f.q}%`)));
  return db
    .select({
      id: s.users.id, name: s.users.name, email: s.users.email, username: s.users.username, role: s.users.role, createdAt: s.users.createdAt,
      company: brandP.companyName, display: creatorP.displayName, score: creatorP.authenticityScore,
      brandPremium: brandP.premiumUntil, creatorPremium: creatorP.premiumUntil, featured: creatorP.featuredUntil,
      bookings: sql<number>`(select count(*)::int from ${s.bookings} b where b.brand_id = ${s.users.id} or b.creator_id = ${s.users.id})`,
    })
    .from(s.users)
    .leftJoin(brandP, eq(brandP.userId, s.users.id))
    .leftJoin(creatorP, eq(creatorP.userId, s.users.id))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(s.users.createdAt))
    .limit(300);
}

export async function adminBookings(db: DB, status?: (typeof s.bookingStatusEnum.enumValues)[number]) {
  return db
    .select({
      id: s.bookings.id, title: s.bookings.title, status: s.bookings.status, type: s.bookings.type, platform: s.bookings.platform, createdAt: s.bookings.createdAt,
      brandName: brandP.companyName, creatorName: creatorP.displayName,
      total: sql<number>`(select coalesce(sum(m.amount_pkr),0)::int from ${s.milestones} m where m.booking_id = ${s.bookings.id})`,
      held: sql<number>`(select coalesce(sum(case when l.type = 'escrow_in' then l.amount_pkr else -l.amount_pkr end),0)::int from ${s.ledgerEntries} l where l.booking_id = ${s.bookings.id})`,
    })
    .from(s.bookings)
    .innerJoin(brandP, eq(brandP.userId, s.bookings.brandId))
    .innerJoin(creatorP, eq(creatorP.userId, s.bookings.creatorId))
    .where(status ? eq(s.bookings.status, status) : undefined)
    .orderBy(desc(s.bookings.createdAt))
    .limit(300);
}

export async function adminTransactions(db: DB) {
  const ledger = await db
    .select({ id: s.ledgerEntries.id, at: s.ledgerEntries.createdAt, type: s.ledgerEntries.type, amountPkr: s.ledgerEntries.amountPkr, note: s.ledgerEntries.note, bookingId: s.bookings.id, title: s.bookings.title })
    .from(s.ledgerEntries)
    .innerJoin(s.bookings, eq(s.bookings.id, s.ledgerEntries.bookingId))
    .orderBy(desc(s.ledgerEntries.createdAt))
    .limit(300);
  const purchases = await db
    .select({ p: s.purchases, name: s.users.name })
    .from(s.purchases)
    .innerJoin(s.users, eq(s.users.id, s.purchases.userId))
    .where(eq(s.purchases.status, "succeeded"))
    .orderBy(desc(s.purchases.completedAt))
    .limit(100);
  const payouts = await db
    .select({ p: s.payouts, name: s.creatorProfiles.displayName })
    .from(s.payouts)
    .innerJoin(s.creatorProfiles, eq(s.creatorProfiles.userId, s.payouts.creatorId))
    .orderBy(desc(s.payouts.createdAt))
    .limit(100);
  return { ledger, purchases, payouts };
}
