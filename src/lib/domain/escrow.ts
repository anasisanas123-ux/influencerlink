/**
 * Pure escrow rules. No database access here — the service layer loads rows,
 * asks these functions what should happen, and writes the result in one transaction.
 */
import { assertWholePkr, splitRelease } from "./money";

export type MilestoneStatus =
  | "pending"
  | "submitted"
  | "revision_requested"
  | "disputed"
  | "released"
  | "refunded"
  | "settled";

export const FINAL_MILESTONE_STATUSES: ReadonlySet<MilestoneStatus> = new Set([
  "released",
  "refunded",
  "settled",
]);

export type LedgerMove = {
  type: "release_creator" | "commission" | "refund_brand";
  amountPkr: number;
};

// ---------- planning milestones ----------

export type MilestoneDraft = { title: string; amountPkr: number; kind: "work" | "bonus" };

export type BookingTerms = {
  type: "ugc" | "dedicated";
  pricingModel: "flat" | "base_plus_bonus";
  /** Flat price, or the guaranteed base for base_plus_bonus. */
  basePkr: number;
  bonusCapPkr: number;
  usageRightsFeePkr: number;
  /** Optional custom split of the base price. Must add up to basePkr. */
  customMilestones?: { title: string; amountPkr: number }[];
};

/**
 * Default milestone plan. Larger deals are split so the creator is paid as work
 * is approved, rather than all at the end:
 *   - under PKR 20,000: one milestone
 *   - UGC: script/concept 30%, final video 70%
 *   - dedicated: script/draft 30%, live post 70%
 * Usage rights fee is paid with the final work milestone. A base+bonus deal adds
 * a separate "bonus" milestone holding the bonus cap, settled after views are measured.
 */
export function planMilestones(t: BookingTerms): MilestoneDraft[] {
  assertWholePkr(t.basePkr);
  assertWholePkr(t.bonusCapPkr);
  assertWholePkr(t.usageRightsFeePkr);
  if (t.basePkr <= 0) throw new Error("Price must be greater than zero");

  let work: MilestoneDraft[];
  if (t.customMilestones && t.customMilestones.length > 0) {
    const sum = t.customMilestones.reduce((s, m) => s + m.amountPkr, 0);
    if (sum !== t.basePkr) throw new Error(`Milestones add up to ${sum}, expected ${t.basePkr}`);
    work = t.customMilestones.map((m) => {
      assertWholePkr(m.amountPkr);
      if (m.amountPkr <= 0) throw new Error("Each milestone needs an amount above zero");
      return { title: m.title, amountPkr: m.amountPkr, kind: "work" as const };
    });
  } else if (t.basePkr < 20_000) {
    work = [{ title: t.type === "ugc" ? "Final content delivered" : "Post published", amountPkr: t.basePkr, kind: "work" }];
  } else {
    const first = Math.round(t.basePkr * 0.3);
    work = [
      { title: t.type === "ugc" ? "Script / concept approved" : "Script / draft approved", amountPkr: first, kind: "work" },
      { title: t.type === "ugc" ? "Final content delivered" : "Post published", amountPkr: t.basePkr - first, kind: "work" },
    ];
  }

  if (t.usageRightsFeePkr > 0) {
    const last = work[work.length - 1];
    work[work.length - 1] = { ...last, title: `${last.title} + usage rights`, amountPkr: last.amountPkr + t.usageRightsFeePkr };
  }

  if (t.pricingModel === "base_plus_bonus") {
    if (t.type !== "dedicated") throw new Error("Performance bonuses only apply to dedicated posts");
    if (t.bonusCapPkr <= 0) throw new Error("A bonus deal needs a bonus cap above zero");
    work.push({ title: "Performance bonus (views)", amountPkr: t.bonusCapPkr, kind: "bonus" });
  }
  return work;
}

/** Total the brand pays into escrow up front. */
export function escrowTotal(drafts: MilestoneDraft[]): number {
  return drafts.reduce((s, m) => s + m.amountPkr, 0);
}

// ---------- transitions ----------

export type MilestoneState = {
  status: MilestoneStatus;
  kind: "work" | "bonus";
  amountPkr: number;
  reviewDeadline: Date | null;
};

export class EscrowError extends Error {}

function requireStatus(m: MilestoneState, allowed: MilestoneStatus[], action: string) {
  if (!allowed.includes(m.status)) {
    throw new EscrowError(`Cannot ${action} a milestone that is ${m.status.replace("_", " ")}`);
  }
}

/** Creator submits work → brand review window opens. */
export function submit(m: MilestoneState, now: Date, autoReleaseDays: number) {
  if (m.kind !== "work") throw new EscrowError("Bonus milestones are settled from measured views, not submitted");
  requireStatus(m, ["pending", "revision_requested"], "submit");
  return {
    status: "submitted" as const,
    submittedAt: now,
    reviewDeadline: new Date(now.getTime() + autoReleaseDays * 86_400_000),
  };
}

/** Brand asks for changes. Clock stops until the creator resubmits. */
export function requestRevision(m: MilestoneState) {
  requireStatus(m, ["submitted"], "request a revision on");
  return { status: "revision_requested" as const, reviewDeadline: null };
}

/** Full release to the creator: brand approval, auto-release, or admin decision. */
export function release(m: MilestoneState, allowFrom: MilestoneStatus[] = ["submitted"]): LedgerMove[] {
  requireStatus(m, allowFrom, "release");
  const { commission, creator } = splitRelease(m.amountPkr);
  return [
    { type: "release_creator", amountPkr: creator },
    { type: "commission", amountPkr: commission },
  ];
}

/** Whether the brand's review window has passed without a decision. */
export function isAutoReleaseDue(m: MilestoneState, now: Date): boolean {
  return m.status === "submitted" && m.reviewDeadline !== null && m.reviewDeadline.getTime() <= now.getTime();
}

/**
 * Either party can dispute work under review. The brand can also dispute a
 * pending milestone once its due date has passed (creator missed the deadline).
 */
export function openDispute(m: MilestoneState & { dueDate?: Date | null }, now: Date) {
  const overdue = m.status === "pending" && m.dueDate != null && m.dueDate.getTime() < now.getTime();
  if (!overdue) requireStatus(m, ["submitted", "revision_requested"], "dispute");
  return { status: "disputed" as const, reviewDeadline: null };
}

/** Creator withdraws from unstarted work: the milestone is refunded to the brand in full. */
export function withdraw(m: MilestoneState): LedgerMove[] {
  requireStatus(m, ["pending", "revision_requested"], "withdraw from");
  return [{ type: "refund_brand", amountPkr: m.amountPkr }];
}

/**
 * Admin resolves a dispute by paying the creator `creatorPct`% of the milestone
 * (commission taken only on what the creator receives) and refunding the rest.
 */
export function resolveDispute(m: MilestoneState, creatorPct: number): { status: MilestoneStatus; moves: LedgerMove[] } {
  requireStatus(m, ["disputed"], "resolve");
  if (!Number.isInteger(creatorPct) || creatorPct < 0 || creatorPct > 100) {
    throw new EscrowError("Creator share must be a whole percentage between 0 and 100");
  }
  const toCreatorGross = Math.round((m.amountPkr * creatorPct) / 100);
  const refund = m.amountPkr - toCreatorGross;
  const moves: LedgerMove[] = [];
  if (toCreatorGross > 0) {
    const { commission, creator } = splitRelease(toCreatorGross);
    moves.push({ type: "release_creator", amountPkr: creator }, { type: "commission", amountPkr: commission });
  }
  if (refund > 0) moves.push({ type: "refund_brand", amountPkr: refund });
  const status: MilestoneStatus = creatorPct === 100 ? "released" : creatorPct === 0 ? "refunded" : "settled";
  return { status, moves };
}

/**
 * Performance bonus: creator earns `per1k` for each full 1,000 views, up to the cap
 * held in escrow. Whatever is not earned goes back to the brand.
 */
export function settleBonus(
  m: MilestoneState,
  views: number,
  per1kPkr: number,
): { earnedPkr: number; moves: LedgerMove[] } {
  if (m.kind !== "bonus") throw new EscrowError("Not a bonus milestone");
  // pending: views read straight from the platform API; submitted: creator-reported views accepted.
  requireStatus(m, ["pending", "submitted"], "settle");
  if (!Number.isInteger(views) || views < 0) throw new EscrowError("Views must be a whole number");
  const earned = Math.min(m.amountPkr, Math.floor(views / 1000) * per1kPkr);
  const moves: LedgerMove[] = [];
  if (earned > 0) {
    const { commission, creator } = splitRelease(earned);
    moves.push({ type: "release_creator", amountPkr: creator }, { type: "commission", amountPkr: commission });
  }
  if (m.amountPkr - earned > 0) moves.push({ type: "refund_brand", amountPkr: m.amountPkr - earned });
  return { earnedPkr: earned, moves };
}

/**
 * Creator reports views for a bonus milestone (platforms without an API). The brand gets
 * the normal review window to accept or dispute; silence auto-settles at the reported views.
 */
export function reportViews(m: MilestoneState, views: number, now: Date, autoReleaseDays: number) {
  if (m.kind !== "bonus") throw new EscrowError("Only bonus milestones take a view count");
  requireStatus(m, ["pending", "revision_requested"], "report views on");
  if (!Number.isInteger(views) || views < 0) throw new EscrowError("Views must be a whole number");
  return {
    status: "submitted" as const,
    measuredViews: views,
    submittedAt: now,
    reviewDeadline: new Date(now.getTime() + autoReleaseDays * 86_400_000),
  };
}

/** Escrow still held for a booking, from its ledger. Must never go negative. */
export function heldBalance(entries: { type: string; amountPkr: number }[]): number {
  return entries.reduce((s, e) => (e.type === "escrow_in" ? s + e.amountPkr : s - e.amountPkr), 0);
}

/** A booking is complete once every milestone has reached a final state. */
export function isBookingComplete(statuses: MilestoneStatus[]): boolean {
  return statuses.length > 0 && statuses.every((s) => FINAL_MILESTONE_STATUSES.has(s));
}
