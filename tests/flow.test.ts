import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createPgliteDb } from "@/lib/db/pglite";
import type { DB } from "@/lib/db/connect";
import * as s from "@/lib/db/schema";
import { registerUser, verifyLogin } from "@/lib/services/accounts";
import { addSelfReportedStats, recommendForCampaign } from "@/lib/services/creators";
import * as bk from "@/lib/services/bookings";

let db: DB;
let brand: { id: string; role: "brand" };
let creator: { id: string; role: "creator" };
let admin: { id: string; role: "admin" };
const DAY = 86_400_000;
const t0 = new Date("2026-12-01T09:00:00Z");

beforeEach(async () => {
  delete process.env.JAZZCASH_MERCHANT_ID; // simulated payments
  delete process.env.YOUTUBE_API_KEY;
  db = await createPgliteDb("memory://");
  brand = { id: await registerUser(db, { role: "brand", name: "Sara", email: "sara@glow.pk", password: "password123", publicName: "GlowCo", city: "Karachi" }), role: "brand" };
  creator = { id: await registerUser(db, { role: "creator", name: "Ali", email: "ali@example.pk", password: "password123", publicName: "Ali Eats", city: "Karachi" }), role: "creator" };
  const [a] = await db.insert(s.users).values({ email: "admin@il.pk", passwordHash: "x", name: "Admin", role: "admin" }).returning();
  admin = { id: a.id, role: "admin" };
  await db.update(s.creatorProfiles).set({ niches: ["Food"], dedicatedRatePkr: 10_000, ugcRatePkr: 7_000 }).where(eq(s.creatorProfiles.userId, creator.id));
  await addSelfReportedStats(db, creator.id, {
    platform: "instagram", handle: "@alieats", followers: 40_000, avgViews: 15_000, avgLikes: 1_200, avgComments: 50, audiencePkPct: 88,
    evidenceUrl: "https://drive.google.com/x", sampleComments: "",
  });
});

const offer = (over: Partial<Parameters<typeof bk.createBooking>[2]> = {}) =>
  bk.createBooking(db, brand, {
    creatorId: creator.id, title: "Biryani masala launch", type: "dedicated", platform: "instagram", niche: "Food",
    brief: "One reel cooking with our new biryani masala, show the pack clearly.", hashtags: "#ad #glowmasala", mentions: "@glowco",
    basePkr: 10_000, deliverBy: new Date(t0.getTime() + 10 * DAY), ...over,
  }, t0);

async function fund(bookingId: string) {
  await bk.acceptBooking(db, creator, bookingId);
  const start = await bk.startPayment(db, brand, bookingId, t0);
  expect(start.mode).toBe("simulated");
  if (start.mode !== "simulated") throw new Error();
  await bk.confirmPayment(db, start.providerRef, { success: true, amountPkr: start.amountPkr, code: "000" });
  return start.providerRef;
}
const milestonesOf = (id: string) => db.select().from(s.milestones).where(eq(s.milestones.bookingId, id)).orderBy(s.milestones.seq);
const ledgerOf = (id: string) => db.select().from(s.ledgerEntries).where(eq(s.ledgerEntries.bookingId, id));
const sumType = (rows: { type: string; amountPkr: number }[], t: string) => rows.filter((r) => r.type === t).reduce((a, r) => a + r.amountPkr, 0);
const goodSubmission = { url: "https://www.instagram.com/reel/abc/", productShown: true, tagsAndDisclosure: true };

describe("accounts", () => {
  it("rejects duplicate emails and wrong passwords", async () => {
    await expect(registerUser(db, { role: "brand", name: "Xavier", email: "SARA@glow.pk", password: "password123", publicName: "Other Co" })).rejects.toThrow(/already exists/);
    await expect(verifyLogin(db, "sara@glow.pk", "nope-nope")).rejects.toThrow(/Wrong email or password/);
    expect(await verifyLogin(db, " Sara@Glow.pk ", "password123")).toBe(brand.id);
  });
});

describe("happy path", () => {
  it("offer → accept → fund → submit → approve pays creator 85% and completes", async () => {
    const id = await offer();
    await fund(id);
    const [b] = await db.select().from(s.bookings).where(eq(s.bookings.id, id));
    expect(b.status).toBe("in_progress");
    expect(b.contractText).toMatch(/15% commission/);
    expect(await bk.heldFor(db, id)).toBe(10_000);

    const [m] = await milestonesOf(id);
    const res = await bk.submitWork(db, creator, m.id, goodSubmission, new Date(t0.getTime() + DAY));
    expect(res.submitted).toBe(true);
    expect(res.status).toBe("warn"); // Instagram: no API → brand confirms by eye

    await bk.approveMilestone(db, brand, m.id);
    const ledger = await ledgerOf(id);
    expect(sumType(ledger, "release_creator")).toBe(8_500);
    expect(sumType(ledger, "commission")).toBe(1_500);
    expect(await bk.heldFor(db, id)).toBe(0);
    const [done] = await db.select().from(s.bookings).where(eq(s.bookings.id, id));
    expect(done.status).toBe("completed");

    await bk.leaveReview(db, brand, id, 5, "Great reel");
    await expect(bk.leaveReview(db, brand, id, 4, "again")).rejects.toThrow(/already reviewed/);
  });

  it("payment confirmation is idempotent", async () => {
    const id = await offer();
    const ref = await fund(id);
    await bk.confirmPayment(db, ref, { success: true, amountPkr: 10_000 });
    expect(sumType(await ledgerOf(id), "escrow_in")).toBe(10_000);
  });

  it("rejects a payment whose amount does not match", async () => {
    const id = await offer();
    await bk.acceptBooking(db, creator, id);
    const start = await bk.startPayment(db, brand, id, t0);
    if (start.mode !== "simulated") throw new Error();
    await expect(bk.confirmPayment(db, start.providerRef, { success: true, amountPkr: 1 })).rejects.toThrow(/expected/);
    expect(await bk.heldFor(db, id)).toBe(0);
  });

  it("approving twice never pays twice", async () => {
    const id = await offer();
    await fund(id);
    const [m] = await milestonesOf(id);
    await bk.submitWork(db, creator, m.id, goodSubmission, t0);
    const results = await Promise.allSettled([bk.approveMilestone(db, brand, m.id), bk.approveMilestone(db, brand, m.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(sumType(await ledgerOf(id), "release_creator")).toBe(8_500);
  });
});

describe("guards", () => {
  it("cannot submit before funding, or submit as someone else", async () => {
    const id = await offer();
    const [m] = await milestonesOf(id);
    await bk.acceptBooking(db, creator, id);
    await expect(bk.submitWork(db, creator, m.id, goodSubmission)).rejects.toThrow(/funded/);
    await expect(bk.submitWork(db, { id: brand.id, role: "creator" }, m.id, goodSubmission)).rejects.toThrow(/Only the booked creator/);
  });

  it("failed checks block submission unless the creator explains", async () => {
    const id = await offer();
    await fund(id);
    const [m] = await milestonesOf(id);
    const r = await bk.submitWork(db, creator, m.id, { url: "https://www.instagram.com/reel/abc/" }, t0);
    expect(r).toMatchObject({ submitted: false, status: "fail" });
    expect((await milestonesOf(id))[0].status).toBe("pending");
    const forced = await bk.submitWork(db, creator, m.id, { url: "https://www.instagram.com/reel/abc/", force: true, notes: "Used Instagram's paid partnership label instead of #ad" }, t0);
    expect(forced.submitted).toBe(true);
  });

  it("milestones must be completed in order", async () => {
    const id = await offer({ basePkr: 30_000 });
    await fund(id);
    const [, second] = await milestonesOf(id);
    await expect(bk.submitWork(db, creator, second.id, goodSubmission, t0)).rejects.toThrow(/Finish/);
  });

  it("cannot cancel after funding", async () => {
    const id = await offer();
    await fund(id);
    await expect(bk.declineOrCancel(db, brand, id)).rejects.toThrow(/before escrow is funded/);
  });
});

describe("auto-release", () => {
  it("releases after the review window and not before", async () => {
    const id = await offer();
    await fund(id);
    const [m] = await milestonesOf(id);
    await bk.submitWork(db, creator, m.id, goodSubmission, t0);
    expect(await bk.runAutoReleases(db, new Date(t0.getTime() + 5 * DAY - 1000))).toBe(0);
    expect(await bk.runAutoReleases(db, new Date(t0.getTime() + 5 * DAY))).toBe(1);
    expect(await bk.runAutoReleases(db, new Date(t0.getTime() + 6 * DAY))).toBe(0);
    expect(sumType(await ledgerOf(id), "release_creator")).toBe(8_500);
  });

  it("a revision request stops the clock", async () => {
    const id = await offer();
    await fund(id);
    const [m] = await milestonesOf(id);
    await bk.submitWork(db, creator, m.id, goodSubmission, t0);
    await bk.requestRevision(db, brand, m.id, "Please show the pack in the first 3 seconds");
    expect(await bk.runAutoReleases(db, new Date(t0.getTime() + 30 * DAY))).toBe(0);
  });
});

describe("disputes", () => {
  it("freezes funds; admin split settles the ledger exactly", async () => {
    const id = await offer();
    await fund(id);
    const [m] = await milestonesOf(id);
    await bk.submitWork(db, creator, m.id, goodSubmission, t0);
    await bk.openDispute(db, brand, m.id, "The reel does not show our product at all, only a competitor's pack.", t0);
    expect(await bk.runAutoReleases(db, new Date(t0.getTime() + 30 * DAY))).toBe(0);

    const [d] = await db.select().from(s.disputes);
    await expect(bk.resolveDispute(db, { id: brand.id, role: "brand" } as never, d.id, 50, "nope nope nope")).rejects.toThrow(/Only admins/);
    await bk.resolveDispute(db, admin, d.id, 30, "Product shown only briefly; partial payment.");
    const ledger = await ledgerOf(id);
    expect(sumType(ledger, "release_creator") + sumType(ledger, "commission")).toBe(3_000);
    expect(sumType(ledger, "refund_brand")).toBe(7_000);
    expect(await bk.heldFor(db, id)).toBe(0);
    expect((await db.select().from(s.bookings).where(eq(s.bookings.id, id)))[0].status).toBe("completed");
  });

  it("full refund of the post also refunds the untouched bonus", async () => {
    const id = await offer({ pricingModel: "base_plus_bonus", bonusPer1kViewsPkr: 100, bonusCapPkr: 5_000 });
    await fund(id);
    const [post] = await milestonesOf(id);
    await bk.submitWork(db, creator, post.id, goodSubmission, t0);
    await bk.openDispute(db, brand, post.id, "Post was deleted after one day, contract says 30 days.", t0);
    const [d] = await db.select().from(s.disputes);
    await bk.resolveDispute(db, admin, d.id, 0, "Post removed early; full refund.");
    expect(sumType(await ledgerOf(id), "refund_brand")).toBe(15_000);
    expect(await bk.heldFor(db, id)).toBe(0);
  });
});

describe("performance bonus", () => {
  it("creator reports views after the window; brand silence settles it", async () => {
    const id = await offer({ pricingModel: "base_plus_bonus", bonusPer1kViewsPkr: 200, bonusCapPkr: 6_000, bonusMeasureAfterDays: 7 });
    await fund(id);
    expect(await bk.heldFor(db, id)).toBe(16_000);
    const [post, bonus] = await milestonesOf(id);
    await bk.submitWork(db, creator, post.id, goodSubmission, t0);
    await bk.approveMilestone(db, brand, post.id);

    await expect(bk.reportBonusViews(db, creator, bonus.id, 22_500, "https://drive.google.com/s", new Date(t0.getTime() + 3 * DAY))).rejects.toThrow(/measured from/);
    await bk.reportBonusViews(db, creator, bonus.id, 22_500, "https://drive.google.com/s", new Date(t0.getTime() + 8 * DAY));
    expect(await bk.runAutoReleases(db, new Date(t0.getTime() + 14 * DAY))).toBe(1);

    const ledger = await ledgerOf(id);
    // 22 × 200 = 4,400 earned; 1,600 refunded
    expect(sumType(ledger, "refund_brand")).toBe(1_600);
    expect(sumType(ledger, "release_creator") + sumType(ledger, "commission")).toBe(10_000 + 4_400);
    expect(await bk.heldFor(db, id)).toBe(0);
  });
});

describe("withdrawal", () => {
  it("creator withdrawal refunds every open milestone", async () => {
    const id = await offer({ basePkr: 30_000 });
    await fund(id);
    await bk.withdrawFromBooking(db, creator, id);
    expect(sumType(await ledgerOf(id), "refund_brand")).toBe(30_000);
    expect(await bk.heldFor(db, id)).toBe(0);
  });
});

describe("recommendations from the database", () => {
  it("recommends the creator for a matching campaign with reasons", async () => {
    const recs = await recommendForCampaign(db, { niche: "Food", type: "dedicated", platform: "instagram", city: "Karachi", budgetPkr: 12_000 });
    expect(recs).toHaveLength(1);
    expect(recs[0].creatorId).toBe(creator.id);
    expect(recs[0].reasons.join(" ")).toMatch(/Based in Karachi/);
    expect(await recommendForCampaign(db, { niche: "Tech", type: "dedicated", platform: "instagram", city: null, budgetPkr: 12_000 })).toHaveLength(0);
  });
});
