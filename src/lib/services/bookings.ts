/**
 * Booking + escrow service. All money movement goes through here.
 *
 * Safety rules:
 *  - Every milestone status change is a conditional UPDATE ("... WHERE status IN (expected)"),
 *    so double clicks or a race with auto-release can never pay twice.
 *  - Every money movement is a ledger row written in the same transaction as the status change.
 *  - After each movement the booking's held balance is re-checked and must stay ≥ 0.
 */
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { DB, Tx } from "../db/connect";
import * as s from "../db/schema";
import * as escrow from "../domain/escrow";
import { generateContract } from "../domain/contract";
import { checkSubmission, youtubeVideoId, type LivePost } from "../domain/verification";
import { buildCheckoutFields, jazzCashConfig, newTxnRef } from "../payments/jazzcash";
import { fetchVideo, youtubeEnabled } from "../integrations/youtube";
import { formatPkr } from "../domain/money";
import { UserError, assert } from "./errors";

type Actor = { id: string; role: "brand" | "creator" | "admin" };
type Booking = typeof s.bookings.$inferSelect;
type Milestone = typeof s.milestones.$inferSelect;

// ---------- helpers ----------

const tagList = (v: string) =>
  v
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);

async function systemMessage(tx: Tx, bookingId: string, body: string) {
  await tx.insert(s.messages).values({ bookingId, senderId: null, body });
}

async function getBooking(tx: Tx, bookingId: string): Promise<Booking> {
  const [b] = await tx.select().from(s.bookings).where(eq(s.bookings.id, bookingId));
  assert(b, "Booking not found");
  return b;
}

function assertParty(b: Booking, actor: Actor) {
  if (actor.role === "admin") return;
  assert(b.brandId === actor.id || b.creatorId === actor.id, "You are not part of this booking");
}

async function getMilestoneWithBooking(tx: Tx, milestoneId: string) {
  const [m] = await tx.select().from(s.milestones).where(eq(s.milestones.id, milestoneId));
  assert(m, "Milestone not found");
  const b = await getBooking(tx, m.bookingId);
  return { m, b };
}

/** Conditional status update; throws if another request changed the milestone first. */
async function transition(
  tx: Tx,
  milestoneId: string,
  from: escrow.MilestoneStatus[],
  patch: Partial<typeof s.milestones.$inferInsert>,
): Promise<Milestone> {
  const [row] = await tx
    .update(s.milestones)
    .set(patch)
    .where(and(eq(s.milestones.id, milestoneId), inArray(s.milestones.status, from)))
    .returning();
  if (!row) throw new UserError("This milestone was just updated by someone else. Refresh and try again.");
  return row;
}

async function applyMoves(tx: Tx, bookingId: string, milestoneId: string | null, moves: escrow.LedgerMove[], note: string) {
  if (moves.length) {
    await tx.insert(s.ledgerEntries).values(moves.map((mv) => ({ bookingId, milestoneId, type: mv.type, amountPkr: mv.amountPkr, note })));
  }
  const held = await heldFor(tx, bookingId);
  if (held < 0) throw new Error(`Escrow for booking ${bookingId} would go negative (${held})`);
}

export async function heldFor(tx: Tx, bookingId: string): Promise<number> {
  const rows = await tx
    .select({ type: s.ledgerEntries.type, amountPkr: s.ledgerEntries.amountPkr })
    .from(s.ledgerEntries)
    .where(eq(s.ledgerEntries.bookingId, bookingId));
  return escrow.heldBalance(rows);
}

async function maybeComplete(tx: Tx, bookingId: string) {
  const ms = await tx.select({ status: s.milestones.status }).from(s.milestones).where(eq(s.milestones.bookingId, bookingId));
  if (escrow.isBookingComplete(ms.map((m) => m.status))) {
    const [done] = await tx
      .update(s.bookings)
      .set({ status: "completed", completedAt: new Date() })
      .where(and(eq(s.bookings.id, bookingId), eq(s.bookings.status, "in_progress")))
      .returning({ id: s.bookings.id });
    if (done) await systemMessage(tx, bookingId, "All milestones are settled. This booking is complete. Please leave each other a review.");
  }
}

const toState = (m: Milestone): escrow.MilestoneState => ({
  status: m.status,
  kind: m.kind,
  amountPkr: m.amountPkr,
  reviewDeadline: m.reviewDeadline,
});

// ---------- create / accept / cancel ----------

export const createBookingSchema = z
  .object({
    creatorId: z.string().uuid(),
    campaignId: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
    title: z.string().trim().min(3).max(120),
    type: z.enum(["ugc", "dedicated"]),
    platform: z.enum(["instagram", "tiktok", "youtube", "facebook"]),
    niche: z.string().trim().max(40).optional(),
    brief: z.string().trim().min(20, "Describe the brief in at least 20 characters").max(4000),
    hashtags: z.string().max(300).default(""),
    mentions: z.string().max(300).default(""),
    mustShowProduct: z.boolean().default(true),
    minLiveDays: z.coerce.number().int().min(0).max(365).default(30),
    pricingModel: z.enum(["flat", "base_plus_bonus"]).default("flat"),
    basePkr: z.coerce.number().int().min(500, "Minimum booking is PKR 500").max(10_000_000),
    bonusPer1kViewsPkr: z.coerce.number().int().min(0).max(100_000).default(0),
    bonusCapPkr: z.coerce.number().int().min(0).max(10_000_000).default(0),
    bonusMeasureAfterDays: z.coerce.number().int().min(1).max(60).default(7),
    usageRights: z.boolean().default(false),
    usageRightsFeePkr: z.coerce.number().int().min(0).max(10_000_000).default(0),
    autoReleaseDays: z.coerce.number().int().min(3).max(14).default(5),
    deliverBy: z.coerce.date(),
  })
  .refine((d) => d.pricingModel === "flat" || (d.bonusPer1kViewsPkr > 0 && d.bonusCapPkr > 0), {
    message: "A performance bonus needs a rate per 1,000 views and a cap",
    path: ["bonusCapPkr"],
  })
  .refine((d) => !d.usageRights || d.usageRightsFeePkr > 0, { message: "Set a fee for usage rights", path: ["usageRightsFeePkr"] });

export async function createBooking(db: DB, brand: Actor, input: z.input<typeof createBookingSchema>, now = new Date()): Promise<string> {
  assert(brand.role === "brand", "Only brands can create bookings");
  const d = createBookingSchema.parse(input);
  assert(d.deliverBy.getTime() > now.getTime() + 86_400_000, "Delivery date must be at least a day from now");

  return db.transaction(async (tx) => {
    const [creator] = await tx
      .select({ id: s.users.id, role: s.users.role, displayName: s.creatorProfiles.displayName })
      .from(s.users)
      .innerJoin(s.creatorProfiles, eq(s.creatorProfiles.userId, s.users.id))
      .where(eq(s.users.id, d.creatorId));
    assert(creator && creator.role === "creator", "Creator not found");
    const [brandProfile] = await tx.select().from(s.brandProfiles).where(eq(s.brandProfiles.userId, brand.id));
    assert(brandProfile, "Complete your brand profile first");

    if (d.type === "dedicated") {
      const [acc] = await tx
        .select({ id: s.socialAccounts.id })
        .from(s.socialAccounts)
        .where(and(eq(s.socialAccounts.creatorId, d.creatorId), eq(s.socialAccounts.platform, d.platform)));
      assert(acc, `This creator has no ${d.platform} account linked`);
    }
    if (d.campaignId) {
      const [c] = await tx.select({ brandId: s.campaigns.brandId }).from(s.campaigns).where(eq(s.campaigns.id, d.campaignId));
      assert(c && c.brandId === brand.id, "Campaign not found");
    }

    let plan: escrow.MilestoneDraft[];
    try {
      plan = escrow.planMilestones({
        type: d.type,
        pricingModel: d.pricingModel,
        basePkr: d.basePkr,
        bonusCapPkr: d.pricingModel === "base_plus_bonus" ? d.bonusCapPkr : 0,
        usageRightsFeePkr: d.usageRights ? d.usageRightsFeePkr : 0,
      });
    } catch (e) {
      throw new UserError((e as Error).message);
    }

    // Due dates: final work milestone on deliverBy; an earlier draft milestone halfway there.
    const workCount = plan.filter((p) => p.kind === "work").length;
    const half = new Date(now.getTime() + (d.deliverBy.getTime() - now.getTime()) / 2);
    const dated = plan.map((p, i) => ({
      ...p,
      dueDate: p.kind === "bonus" ? null : i === workCount - 1 ? d.deliverBy : half,
    }));

    const requirements: s.BookingRequirements = {
      hashtags: tagList(d.hashtags).map((t) => (t.startsWith("#") ? t : `#${t}`)),
      mentions: tagList(d.mentions).map((t) => (t.startsWith("@") ? t : `@${t}`)),
      mustShowProduct: d.mustShowProduct,
      minLiveDays: d.type === "dedicated" ? d.minLiveDays : 0,
    };

    const contractText = generateContract({
      brandName: brandProfile.companyName,
      creatorName: creator.displayName,
      title: d.title,
      type: d.type,
      platform: d.platform,
      brief: d.brief,
      ...requirements,
      pricingModel: d.pricingModel,
      bonusPer1kViewsPkr: d.bonusPer1kViewsPkr,
      bonusCapPkr: d.bonusCapPkr,
      bonusMeasureAfterDays: d.bonusMeasureAfterDays,
      usageRights: d.usageRights,
      usageRightsFeePkr: d.usageRights ? d.usageRightsFeePkr : 0,
      autoReleaseDays: d.autoReleaseDays,
      milestones: dated,
    });

    const [b] = await tx
      .insert(s.bookings)
      .values({
        brandId: brand.id,
        creatorId: d.creatorId,
        campaignId: d.campaignId ?? null,
        title: d.title,
        type: d.type,
        platform: d.platform,
        niche: d.niche || null,
        brief: d.brief,
        requirements,
        pricingModel: d.pricingModel,
        bonusPer1kViewsPkr: d.pricingModel === "base_plus_bonus" ? d.bonusPer1kViewsPkr : 0,
        bonusCapPkr: d.pricingModel === "base_plus_bonus" ? d.bonusCapPkr : 0,
        bonusMeasureAfterDays: d.bonusMeasureAfterDays,
        usageRights: d.usageRights,
        usageRightsFeePkr: d.usageRights ? d.usageRightsFeePkr : 0,
        autoReleaseDays: d.autoReleaseDays,
        contractText,
        brandSignedAt: now, // brand signs by sending the offer
        status: "proposed",
      })
      .returning({ id: s.bookings.id });

    await tx.insert(s.milestones).values(
      dated.map((p, i) => ({ bookingId: b.id, seq: i + 1, kind: p.kind, title: p.title, amountPkr: p.amountPkr, dueDate: p.dueDate })),
    );
    await systemMessage(tx, b.id, `${brandProfile.companyName} sent an offer for ${formatPkr(escrow.escrowTotal(plan))}.`);
    return b.id;
  });
}

export async function acceptBooking(db: DB, creator: Actor, bookingId: string) {
  await db.transaction(async (tx) => {
    const b = await getBooking(tx, bookingId);
    assert(b.creatorId === creator.id, "Only the invited creator can accept");
    const [row] = await tx
      .update(s.bookings)
      .set({ status: "awaiting_payment", creatorSignedAt: new Date() })
      .where(and(eq(s.bookings.id, bookingId), eq(s.bookings.status, "proposed")))
      .returning({ id: s.bookings.id });
    assert(row, "This offer is no longer open");
    await systemMessage(tx, bookingId, "Creator accepted and signed the agreement. Waiting for the brand to fund escrow.");
  });
}

export async function declineOrCancel(db: DB, actor: Actor, bookingId: string) {
  await db.transaction(async (tx) => {
    const b = await getBooking(tx, bookingId);
    assertParty(b, actor);
    const status = actor.id === b.creatorId ? "declined" : "cancelled";
    const [row] = await tx
      .update(s.bookings)
      .set({ status })
      .where(and(eq(s.bookings.id, bookingId), inArray(s.bookings.status, ["proposed", "awaiting_payment"])))
      .returning({ id: s.bookings.id });
    assert(row, "Bookings can only be cancelled before escrow is funded. After that, open a dispute.");
    await systemMessage(tx, bookingId, status === "declined" ? "Creator declined the offer." : "Booking cancelled before payment.");
  });
}

// ---------- payment / funding ----------

export async function escrowAmount(tx: Tx, bookingId: string): Promise<number> {
  const [r] = await tx
    .select({ total: sql<number>`coalesce(sum(${s.milestones.amountPkr}), 0)::int` })
    .from(s.milestones)
    .where(eq(s.milestones.bookingId, bookingId));
  return Number(r.total);
}

export type CheckoutStart =
  | { mode: "jazzcash"; postUrl: string; fields: Record<string, string> }
  | { mode: "simulated"; providerRef: string; amountPkr: number };

export async function startPayment(db: DB, brand: Actor, bookingId: string, now = new Date()): Promise<CheckoutStart> {
  return db.transaction(async (tx) => {
    const b = await getBooking(tx, bookingId);
    assert(b.brandId === brand.id, "Only the brand can pay for this booking");
    assert(b.status === "awaiting_payment", "This booking is not waiting for payment");
    const amountPkr = await escrowAmount(tx, bookingId);
    const providerRef = newTxnRef(now);
    const cfg = jazzCashConfig();
    await tx.insert(s.payments).values({ bookingId, provider: cfg ? "jazzcash" : "simulated", providerRef, amountPkr });
    if (!cfg) return { mode: "simulated", providerRef, amountPkr };
    const fields = buildCheckoutFields(cfg, {
      txnRefNo: providerRef,
      amountPkr,
      billReference: bookingId.replace(/-/g, "").slice(0, 20),
      description: `InfluenceLink escrow ${b.title}`,
      now,
    });
    return { mode: "jazzcash", postUrl: cfg.postUrl, fields };
  });
}

/**
 * Records the provider's answer. Idempotent: JazzCash may post the same result
 * more than once, and the browser may be refreshed.
 */
export async function confirmPayment(
  db: DB,
  providerRef: string,
  result: { success: boolean; amountPkr?: number; code?: string; message?: string; raw?: Record<string, string> },
): Promise<{ bookingId: string; funded: boolean }> {
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(s.payments).where(eq(s.payments.providerRef, providerRef));
    assert(p, "Unknown payment reference");
    if (p.status !== "initiated") return { bookingId: p.bookingId, funded: p.status === "succeeded" };

    if (!result.success) {
      await tx
        .update(s.payments)
        .set({ status: "failed", responseCode: result.code, responseMessage: result.message, raw: result.raw, completedAt: new Date() })
        .where(and(eq(s.payments.id, p.id), eq(s.payments.status, "initiated")));
      return { bookingId: p.bookingId, funded: false };
    }
    if (result.amountPkr !== undefined && result.amountPkr !== p.amountPkr) {
      throw new Error(`Payment ${providerRef}: paid ${result.amountPkr}, expected ${p.amountPkr}`);
    }

    const [marked] = await tx
      .update(s.payments)
      .set({ status: "succeeded", responseCode: result.code, responseMessage: result.message, raw: result.raw, completedAt: new Date() })
      .where(and(eq(s.payments.id, p.id), eq(s.payments.status, "initiated")))
      .returning({ id: s.payments.id });
    if (!marked) return { bookingId: p.bookingId, funded: true };

    await tx.insert(s.ledgerEntries).values({ bookingId: p.bookingId, type: "escrow_in", amountPkr: p.amountPkr, note: `Payment ${providerRef}` });

    const [funded] = await tx
      .update(s.bookings)
      .set({ status: "in_progress", fundedAt: new Date() })
      .where(and(eq(s.bookings.id, p.bookingId), eq(s.bookings.status, "awaiting_payment")))
      .returning({ id: s.bookings.id });

    if (!funded) {
      // Money arrived for a booking that is no longer payable (cancelled, or paid twice).
      await tx.insert(s.ledgerEntries).values({ bookingId: p.bookingId, type: "refund_brand", amountPkr: p.amountPkr, note: `Refund: booking not payable (payment ${providerRef})` });
      await systemMessage(tx, p.bookingId, `A payment of ${formatPkr(p.amountPkr)} arrived after this booking stopped accepting payment. It is marked for refund.`);
      return { bookingId: p.bookingId, funded: false };
    }
    await systemMessage(tx, p.bookingId, `${formatPkr(p.amountPkr)} is now held in escrow. The creator can start work.`);
    return { bookingId: p.bookingId, funded: true };
  });
}

// ---------- work submission & review ----------

export const submitWorkSchema = z.object({
  url: z.string().trim().url("Enter the full link, starting with https://").max(500),
  notes: z.string().trim().max(2000).default(""),
  productShown: z.boolean().default(false),
  tagsAndDisclosure: z.boolean().default(false),
  rawFilesIncluded: z.boolean().default(false),
  /** Creator submits despite failed checks; notes must explain why. */
  force: z.boolean().default(false),
});

export type SubmitResult = { submitted: boolean; status: "pass" | "warn" | "fail"; checks: s.CheckItem[] };

async function loadLivePost(b: Booking, url: string, tx: Tx): Promise<LivePost | null> {
  if (b.platform !== "youtube" || !youtubeEnabled()) return null;
  const id = youtubeVideoId(url);
  if (!id) return null;
  try {
    const v = await fetchVideo(id);
    const [acc] = await tx
      .select({ externalId: s.socialAccounts.externalId })
      .from(s.socialAccounts)
      .where(and(eq(s.socialAccounts.creatorId, b.creatorId), eq(s.socialAccounts.platform, "youtube")));
    const ownedByCreator = acc?.externalId && v.channelId ? acc.externalId === v.channelId : null;
    return { ...v, ownedByCreator };
  } catch {
    return null; // API down → fall back to manual review
  }
}

export async function submitWork(db: DB, creator: Actor, milestoneId: string, input: z.input<typeof submitWorkSchema>, now = new Date()): Promise<SubmitResult> {
  const d = submitWorkSchema.parse(input);
  const pre = await getMilestoneWithBooking(db, milestoneId);
  assert(pre.b.creatorId === creator.id, "Only the booked creator can submit work");
  const livePost = await loadLivePost(pre.b, d.url, db); // network call outside the transaction

  return db.transaction(async (tx) => {
    const { m, b } = await getMilestoneWithBooking(tx, milestoneId);
    assert(b.status === "in_progress", "Escrow must be funded before work is submitted");
    assert(m.kind === "work", "Bonus milestones are settled from views, not submitted");

    const all = await tx.select().from(s.milestones).where(eq(s.milestones.bookingId, b.id)).orderBy(asc(s.milestones.seq));
    const work = all.filter((x) => x.kind === "work");
    const earlierOpen = work.filter((x) => x.seq < m.seq && !escrow.FINAL_MILESTONE_STATUSES.has(x.status));
    assert(earlierOpen.length === 0, `Finish "${earlierOpen[0]?.title}" first`);
    const isPublishStep = m.id === work[work.length - 1].id;

    const result = checkSubmission({
      // Only the final milestone of a dedicated booking is the live post; earlier ones are drafts.
      bookingType: b.type === "dedicated" && isPublishStep ? "dedicated" : "ugc",
      platform: b.platform,
      requirements: b.requirements,
      url: d.url,
      declarations: { productShown: d.productShown, tagsAndDisclosure: d.tagsAndDisclosure, rawFilesIncluded: d.rawFilesIncluded },
      bookingCreatedAt: b.createdAt,
      livePost: isPublishStep ? livePost : null,
    });

    const goAhead = result.status !== "fail" || (d.force && d.notes.length >= 10);
    await tx.insert(s.submissions).values({
      milestoneId,
      url: d.url,
      notes: d.notes,
      declarations: { productShown: d.productShown, tagsAndDisclosure: d.tagsAndDisclosure, rawFilesIncluded: d.rawFilesIncluded },
      checkStatus: result.status,
      checks: result.checks,
    });
    if (!goAhead) return { submitted: false, ...result };

    let next;
    try {
      next = escrow.submit(toState(m), now, b.autoReleaseDays);
    } catch (e) {
      throw new UserError((e as Error).message);
    }
    await transition(tx, milestoneId, ["pending", "revision_requested"], next);
    const note = result.status === "pass" ? "All automatic checks passed." : result.status === "warn" ? "Some items need the brand to confirm by eye." : "Submitted despite failed checks (see creator notes).";
    await systemMessage(tx, b.id, `Creator submitted "${m.title}". ${note} Auto-approves on ${next.reviewDeadline.toISOString().slice(0, 10)} unless the brand responds.`);
    return { submitted: true, ...result };
  });
}

/** Release a submitted milestone (brand approval, auto-release, or admin). */
async function releaseSubmitted(tx: Tx, m: Milestone, b: Booking, reason: string) {
  if (m.kind === "bonus") {
    assert(m.measuredViews != null, "No view count reported yet");
    const r = escrow.settleBonus(toState(m), m.measuredViews, b.bonusPer1kViewsPkr);
    await transition(tx, m.id, ["submitted"], { status: "settled", earnedPkr: r.earnedPkr, settledAt: new Date(), reviewDeadline: null });
    await applyMoves(tx, b.id, m.id, r.moves, `Bonus settled (${reason})`);
    await systemMessage(tx, b.id, `Bonus settled at ${m.measuredViews.toLocaleString()} views: ${formatPkr(r.earnedPkr)} earned, ${formatPkr(m.amountPkr - r.earnedPkr)} returned to the brand (${reason}).`);
  } else {
    const moves = escrow.release(toState(m));
    await transition(tx, m.id, ["submitted"], { status: "released", settledAt: new Date(), reviewDeadline: null });
    await applyMoves(tx, b.id, m.id, moves, `Released (${reason})`);
    await systemMessage(tx, b.id, `"${m.title}" approved (${reason}). ${formatPkr(moves[0].amountPkr)} released to the creator.`);
  }
  await maybeComplete(tx, b.id);
}

export async function approveMilestone(db: DB, brand: Actor, milestoneId: string) {
  await db.transaction(async (tx) => {
    const { m, b } = await getMilestoneWithBooking(tx, milestoneId);
    assert(b.brandId === brand.id, "Only the brand can approve work");
    assert(m.status === "submitted", "Nothing to approve");
    await releaseSubmitted(tx, m, b, "approved by brand");
  });
}

export async function requestRevision(db: DB, brand: Actor, milestoneId: string, feedback: string) {
  const fb = feedback.trim();
  assert(fb.length >= 10, "Tell the creator what to change (at least 10 characters)");
  await db.transaction(async (tx) => {
    const { m, b } = await getMilestoneWithBooking(tx, milestoneId);
    assert(b.brandId === brand.id, "Only the brand can request changes");
    let next;
    try {
      next = escrow.requestRevision(toState(m));
    } catch (e) {
      throw new UserError((e as Error).message);
    }
    await transition(tx, milestoneId, ["submitted"], next);
    const [latest] = await tx
      .select({ id: s.submissions.id })
      .from(s.submissions)
      .where(eq(s.submissions.milestoneId, milestoneId))
      .orderBy(sql`${s.submissions.createdAt} desc`)
      .limit(1);
    if (latest) await tx.update(s.submissions).set({ feedback: fb }).where(eq(s.submissions.id, latest.id));
    await systemMessage(tx, b.id, `Brand requested changes to "${m.title}": ${fb}`);
  });
}

// ---------- performance bonus ----------

async function bonusContext(tx: Tx, milestoneId: string, now: Date) {
  const { m, b } = await getMilestoneWithBooking(tx, milestoneId);
  assert(m.kind === "bonus", "Not a bonus milestone");
  assert(b.status === "in_progress", "Booking is not active");
  const work = (await tx.select().from(s.milestones).where(eq(s.milestones.bookingId, b.id)).orderBy(asc(s.milestones.seq))).filter((x) => x.kind === "work");
  assert(work.every((w) => escrow.FINAL_MILESTONE_STATUSES.has(w.status)), "The post must be approved before the bonus is measured");
  const post = work[work.length - 1];
  assert(post.submittedAt, "Post has not been submitted");
  const measureFrom = new Date(post.submittedAt.getTime() + b.bonusMeasureAfterDays * 86_400_000);
  assert(now >= measureFrom, `Views are measured from ${measureFrom.toISOString().slice(0, 10)}`);
  const [sub] = await tx
    .select({ url: s.submissions.url })
    .from(s.submissions)
    .where(eq(s.submissions.milestoneId, post.id))
    .orderBy(sql`${s.submissions.createdAt} desc`)
    .limit(1);
  return { m, b, postUrl: sub?.url ?? null };
}

/** Creator reports views + screenshot link (platforms without an API). */
export async function reportBonusViews(db: DB, creator: Actor, milestoneId: string, views: number, evidenceUrl: string, now = new Date()) {
  assert(z.string().url().safeParse(evidenceUrl).success, "Add a link to a screenshot of the post's insights");
  await db.transaction(async (tx) => {
    const { m, b } = await bonusContext(tx, milestoneId, now);
    assert(b.creatorId === creator.id, "Only the creator can report views");
    let next;
    try {
      next = escrow.reportViews(toState(m), views, now, b.autoReleaseDays);
    } catch (e) {
      throw new UserError((e as Error).message);
    }
    await transition(tx, milestoneId, ["pending", "revision_requested"], next);
    await tx.insert(s.submissions).values({ milestoneId, url: evidenceUrl, notes: `${views} views reported`, checkStatus: "warn", checks: [{ code: "views", status: "warn", detail: "Self-reported views; brand to confirm against the screenshot." }] });
    await systemMessage(tx, b.id, `Creator reported ${views.toLocaleString()} views for the bonus. The brand can accept or dispute until ${next.reviewDeadline.toISOString().slice(0, 10)}.`);
  });
}

/** YouTube: read views straight from the API and settle immediately. */
export async function measureBonusFromApi(db: DB, actor: Actor, milestoneId: string, now = new Date()) {
  assert(youtubeEnabled(), "Automatic view measurement is not configured");
  const pre = await db.transaction((tx) => bonusContext(tx, milestoneId, now));
  assertParty(pre.b, actor);
  assert(pre.b.platform === "youtube", "Automatic measurement is only available for YouTube");
  const id = pre.postUrl ? youtubeVideoId(pre.postUrl) : null;
  assert(id, "Could not find the YouTube video for this booking");
  const v = await fetchVideo(id);
  assert(v.exists && v.views != null, "Video is unavailable; it may have been removed");
  await db.transaction(async (tx) => {
    const { m, b } = await bonusContext(tx, milestoneId, now);
    const r = escrow.settleBonus(toState(m), v.views!, b.bonusPer1kViewsPkr);
    await transition(tx, m.id, ["pending"], { status: "settled", measuredViews: v.views, earnedPkr: r.earnedPkr, settledAt: new Date() });
    await applyMoves(tx, b.id, m.id, r.moves, "Bonus settled from YouTube API");
    await systemMessage(tx, b.id, `YouTube reports ${v.views!.toLocaleString()} views. Bonus: ${formatPkr(r.earnedPkr)} earned, ${formatPkr(m.amountPkr - r.earnedPkr)} returned to the brand.`);
    await maybeComplete(tx, b.id);
  });
}

// ---------- auto-release ----------

/** Approves every submission whose review window has passed. Safe to run repeatedly. */
export async function runAutoReleases(db: DB, now = new Date(), bookingId?: string): Promise<number> {
  const due = await db
    .select({ id: s.milestones.id })
    .from(s.milestones)
    .where(
      and(
        eq(s.milestones.status, "submitted"),
        lte(s.milestones.reviewDeadline, now),
        bookingId ? eq(s.milestones.bookingId, bookingId) : undefined,
      ),
    );
  let released = 0;
  for (const { id } of due) {
    try {
      await db.transaction(async (tx) => {
        const { m, b } = await getMilestoneWithBooking(tx, id);
        if (!escrow.isAutoReleaseDue(toState(m), now)) return;
        await releaseSubmitted(tx, m, b, `no response within ${b.autoReleaseDays} days`);
        released++;
      });
    } catch (e) {
      if (!(e instanceof UserError)) throw e; // lost a race with a manual action: fine
    }
  }
  return released;
}

// ---------- disputes ----------

export async function openDispute(db: DB, actor: Actor, milestoneId: string, reason: string, now = new Date()) {
  const r = reason.trim();
  assert(r.length >= 20, "Explain the problem in at least 20 characters");
  await db.transaction(async (tx) => {
    const { m, b } = await getMilestoneWithBooking(tx, milestoneId);
    assert(actor.role !== "admin", "Admins resolve disputes rather than open them");
    assertParty(b, actor);
    assert(b.status === "in_progress", "Only active bookings can be disputed");
    if (m.status === "pending") assert(actor.id === b.brandId, "Only the brand can dispute a missed deadline");
    let next;
    try {
      next = escrow.openDispute({ ...toState(m), dueDate: m.dueDate }, now);
    } catch (e) {
      throw new UserError((e as Error).message);
    }
    await transition(tx, milestoneId, ["pending", "submitted", "revision_requested"], next);
    await tx.insert(s.disputes).values({ bookingId: b.id, milestoneId, openedBy: actor.id, reason: r });
    await systemMessage(tx, b.id, `A dispute was opened on "${m.title}". The money stays in escrow until the InfluenceLink team decides. Reason: ${r}`);
  });
}

export async function resolveDispute(db: DB, admin: Actor, disputeId: string, creatorPct: number, note: string) {
  assert(admin.role === "admin", "Only admins can resolve disputes");
  assert(note.trim().length >= 10, "Write a short explanation for both parties");
  await db.transaction(async (tx) => {
    const [d] = await tx.select().from(s.disputes).where(eq(s.disputes.id, disputeId));
    assert(d && d.status === "open", "Dispute not found or already resolved");
    const { m, b } = await getMilestoneWithBooking(tx, d.milestoneId);
    let r;
    try {
      r = escrow.resolveDispute(toState(m), creatorPct);
    } catch (e) {
      throw new UserError((e as Error).message);
    }
    await transition(tx, m.id, ["disputed"], { status: r.status, settledAt: new Date() });
    await applyMoves(tx, b.id, m.id, r.moves, `Dispute resolved: ${creatorPct}% to creator`);
    await tx
      .update(s.disputes)
      .set({ status: "resolved", creatorPct, resolutionNote: note.trim(), resolvedBy: admin.id, resolvedAt: new Date() })
      .where(eq(s.disputes.id, disputeId));
    await systemMessage(tx, b.id, `Dispute on "${m.title}" resolved: ${creatorPct}% of ${formatPkr(m.amountPkr)} to the creator, the rest refunded. Note: ${note.trim()}`);

    // If the publish step was refunded in full, later milestones (e.g. bonus) can never happen.
    if (r.status === "refunded") {
      const later = await tx
        .select()
        .from(s.milestones)
        .where(and(eq(s.milestones.bookingId, b.id), inArray(s.milestones.status, ["pending", "revision_requested"])));
      for (const x of later.filter((x) => x.seq > m.seq)) {
        await transition(tx, x.id, ["pending", "revision_requested"], { status: "refunded", settledAt: new Date() });
        await applyMoves(tx, b.id, x.id, [{ type: "refund_brand", amountPkr: x.amountPkr }], "Refunded: earlier milestone refunded in dispute");
      }
    }
    await maybeComplete(tx, b.id);
  });
}

/** Creator backs out of all unstarted milestones; their amounts go back to the brand. */
export async function withdrawFromBooking(db: DB, creator: Actor, bookingId: string) {
  await db.transaction(async (tx) => {
    const b = await getBooking(tx, bookingId);
    assert(b.creatorId === creator.id, "Only the creator can withdraw");
    assert(b.status === "in_progress", "Nothing to withdraw from");
    const ms = await tx.select().from(s.milestones).where(eq(s.milestones.bookingId, bookingId));
    assert(!ms.some((m) => m.status === "submitted" || m.status === "disputed"), "Wait for submitted or disputed work to be settled first");
    const open = ms.filter((m) => m.status === "pending" || m.status === "revision_requested");
    assert(open.length > 0, "Nothing left to withdraw from");
    let total = 0;
    for (const m of open) {
      const moves = escrow.withdraw(toState(m));
      await transition(tx, m.id, ["pending", "revision_requested"], { status: "refunded", settledAt: new Date() });
      await applyMoves(tx, bookingId, m.id, moves, "Creator withdrew");
      total += m.amountPkr;
    }
    await systemMessage(tx, bookingId, `Creator withdrew from the remaining work. ${formatPkr(total)} will be refunded to the brand.`);
    await maybeComplete(tx, bookingId);
  });
}

// ---------- messages & reviews ----------

export async function postMessage(db: DB, actor: Actor, bookingId: string, body: string) {
  const text = body.trim();
  assert(text.length > 0 && text.length <= 4000, "Message must be 1–4000 characters");
  const b = await getBooking(db, bookingId);
  assertParty(b, actor);
  await db.insert(s.messages).values({ bookingId, senderId: actor.id, body: text });
}

export async function leaveReview(db: DB, actor: Actor, bookingId: string, rating: number, comment: string) {
  assert(Number.isInteger(rating) && rating >= 1 && rating <= 5, "Rating must be 1–5 stars");
  const b = await getBooking(db, bookingId);
  assert(actor.id === b.brandId || actor.id === b.creatorId, "You are not part of this booking");
  assert(b.status === "completed", "You can review once the booking is complete");
  const toUserId = actor.id === b.brandId ? b.creatorId : b.brandId;
  try {
    await db.insert(s.reviews).values({ bookingId, fromUserId: actor.id, toUserId, rating, comment: comment.trim().slice(0, 1000) });
  } catch {
    throw new UserError("You already reviewed this booking");
  }
}
