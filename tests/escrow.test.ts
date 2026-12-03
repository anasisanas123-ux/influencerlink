import { describe, expect, it } from "vitest";
import {
  EscrowError,
  escrowTotal,
  heldBalance,
  isAutoReleaseDue,
  isBookingComplete,
  openDispute,
  planMilestones,
  release,
  requestRevision,
  resolveDispute,
  settleBonus,
  submit,
  withdraw,
  type MilestoneState,
} from "@/lib/domain/escrow";
import { splitRelease } from "@/lib/domain/money";

const m = (over: Partial<MilestoneState> = {}): MilestoneState => ({
  status: "pending",
  kind: "work",
  amountPkr: 10_000,
  reviewDeadline: null,
  ...over,
});
const sum = (moves: { amountPkr: number }[]) => moves.reduce((s, x) => s + x.amountPkr, 0);

describe("commission", () => {
  it("takes 15% and the parts always add up", () => {
    expect(splitRelease(10_000)).toEqual({ commission: 1_500, creator: 8_500 });
    for (const amt of [1, 7, 333, 8_333, 12_345, 99_999]) {
      const { commission, creator } = splitRelease(amt);
      expect(commission + creator).toBe(amt);
    }
  });
  it("rejects fractional or negative amounts", () => {
    expect(() => splitRelease(10.5)).toThrow();
    expect(() => splitRelease(-1)).toThrow();
  });
});

describe("planMilestones", () => {
  it("uses one milestone for small deals", () => {
    const plan = planMilestones({ type: "ugc", pricingModel: "flat", basePkr: 8_000, bonusCapPkr: 0, usageRightsFeePkr: 0 });
    expect(plan).toHaveLength(1);
    expect(escrowTotal(plan)).toBe(8_000);
  });

  it("splits larger deals 30/70 and adds usage rights to the final milestone", () => {
    const plan = planMilestones({ type: "dedicated", pricingModel: "flat", basePkr: 25_001, bonusCapPkr: 0, usageRightsFeePkr: 5_000 });
    expect(plan.map((p) => p.amountPkr)).toEqual([7_500, 22_501]);
    expect(plan[1].title).toMatch(/usage rights/);
    expect(escrowTotal(plan)).toBe(30_001);
  });

  it("holds the bonus cap in a separate bonus milestone", () => {
    const plan = planMilestones({ type: "dedicated", pricingModel: "base_plus_bonus", basePkr: 10_000, bonusCapPkr: 6_000, usageRightsFeePkr: 0 });
    expect(plan.at(-1)).toMatchObject({ kind: "bonus", amountPkr: 6_000 });
    expect(escrowTotal(plan)).toBe(16_000);
  });

  it("rejects bonuses on UGC and custom splits that don't add up", () => {
    expect(() => planMilestones({ type: "ugc", pricingModel: "base_plus_bonus", basePkr: 10_000, bonusCapPkr: 1_000, usageRightsFeePkr: 0 })).toThrow();
    expect(() =>
      planMilestones({ type: "ugc", pricingModel: "flat", basePkr: 10_000, bonusCapPkr: 0, usageRightsFeePkr: 0, customMilestones: [{ title: "a", amountPkr: 4_000 }, { title: "b", amountPkr: 5_000 }] }),
    ).toThrow(/add up/);
  });
});

describe("milestone lifecycle", () => {
  const now = new Date("2026-12-01T10:00:00Z");

  it("submit starts the auto-release clock", () => {
    const r = submit(m(), now, 5);
    expect(r.status).toBe("submitted");
    expect(r.reviewDeadline.toISOString()).toBe("2026-12-06T10:00:00.000Z");
    expect(isAutoReleaseDue(m({ status: "submitted", reviewDeadline: r.reviewDeadline }), new Date("2026-12-06T09:59:59Z"))).toBe(false);
    expect(isAutoReleaseDue(m({ status: "submitted", reviewDeadline: r.reviewDeadline }), new Date("2026-12-06T10:00:00Z"))).toBe(true);
  });

  it("revision stops the clock; resubmission restarts it", () => {
    const r = requestRevision(m({ status: "submitted", reviewDeadline: now }));
    expect(r).toEqual({ status: "revision_requested", reviewDeadline: null });
    expect(submit(m({ status: "revision_requested" }), now, 5).status).toBe("submitted");
  });

  it("release pays creator 85% and platform 15%", () => {
    const moves = release(m({ status: "submitted" }));
    expect(moves).toEqual([
      { type: "release_creator", amountPkr: 8_500 },
      { type: "commission", amountPkr: 1_500 },
    ]);
  });

  it("cannot release twice or release unsubmitted work", () => {
    expect(() => release(m({ status: "released" }))).toThrow(EscrowError);
    expect(() => release(m({ status: "pending" }))).toThrow(EscrowError);
  });

  it("disputes freeze the money; admin split pays commission only on the creator part", () => {
    expect(openDispute(m({ status: "submitted" }), now).status).toBe("disputed");
    const r = resolveDispute(m({ status: "disputed" }), 40);
    expect(r.status).toBe("settled");
    expect(r.moves).toEqual([
      { type: "release_creator", amountPkr: 3_400 },
      { type: "commission", amountPkr: 600 },
      { type: "refund_brand", amountPkr: 6_000 },
    ]);
    expect(sum(r.moves)).toBe(10_000);
    expect(resolveDispute(m({ status: "disputed" }), 0)).toEqual({ status: "refunded", moves: [{ type: "refund_brand", amountPkr: 10_000 }] });
    expect(resolveDispute(m({ status: "disputed" }), 100).status).toBe("released");
  });

  it("brand can dispute a pending milestone only once it is overdue", () => {
    expect(() => openDispute(m({ status: "pending" }), now)).toThrow(EscrowError);
    expect(openDispute({ ...m({ status: "pending" }), dueDate: new Date("2026-11-30T00:00:00Z") }, now).status).toBe("disputed");
  });

  it("creator withdrawal refunds the brand in full", () => {
    expect(withdraw(m())).toEqual([{ type: "refund_brand", amountPkr: 10_000 }]);
    expect(() => withdraw(m({ status: "submitted" }))).toThrow(EscrowError);
  });
});

describe("performance bonus", () => {
  const bonus = m({ kind: "bonus", amountPkr: 6_000 });

  it("pays per full 1,000 views and refunds the unused cap", () => {
    const r = settleBonus(bonus, 25_900, 200); // 25 × 200 = 5,000
    expect(r.earnedPkr).toBe(5_000);
    expect(r.moves).toEqual([
      { type: "release_creator", amountPkr: 4_250 },
      { type: "commission", amountPkr: 750 },
      { type: "refund_brand", amountPkr: 1_000 },
    ]);
  });

  it("never exceeds the cap held in escrow", () => {
    const r = settleBonus(bonus, 1_000_000, 200);
    expect(r.earnedPkr).toBe(6_000);
    expect(sum(r.moves)).toBe(6_000);
  });

  it("refunds everything when views are below 1,000", () => {
    expect(settleBonus(bonus, 999, 200).moves).toEqual([{ type: "refund_brand", amountPkr: 6_000 }]);
  });

  it("cannot submit a bonus milestone like work", () => {
    expect(() => submit(bonus, new Date(), 5)).toThrow(EscrowError);
  });
});

describe("ledger", () => {
  it("held balance reaches exactly zero when everything settles", () => {
    const entries = [
      { type: "escrow_in", amountPkr: 16_000 },
      ...release(m({ status: "submitted" })),
      ...settleBonus(m({ kind: "bonus", amountPkr: 6_000 }), 10_000, 200).moves,
    ];
    expect(heldBalance(entries)).toBe(0);
  });

  it("booking completes only when every milestone is final", () => {
    expect(isBookingComplete(["released", "settled"])).toBe(true);
    expect(isBookingComplete(["released", "submitted"])).toBe(false);
    expect(isBookingComplete([])).toBe(false);
  });
});
