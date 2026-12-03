import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createPgliteDb } from "@/lib/db/pglite";
import type { DB } from "@/lib/db/connect";
import * as s from "@/lib/db/schema";
import { extendPeriod } from "@/lib/domain/products";
import { registerUser } from "@/lib/services/accounts";
import { createCampaign, updateCreatorProfile } from "@/lib/services/creators";
import { campaignAllowance, confirmPurchase, recheckAuthenticityNow, startPurchase } from "@/lib/services/purchases";

let db: DB;
let brand: { id: string; role: "brand" };
let creator: { id: string; role: "creator" };
const DAY = 86_400_000;
const t0 = new Date("2026-12-01T00:00:00Z");

beforeEach(async () => {
  delete process.env.JAZZCASH_MERCHANT_ID;
  db = await createPgliteDb("memory://");
  brand = { id: await registerUser(db, { role: "brand", name: "Sara", email: "s@b.pk", password: "password123", publicName: "GlowCo" }), role: "brand" };
  creator = { id: await registerUser(db, { role: "creator", name: "Ali", email: "a@c.pk", password: "password123", publicName: "Ali Eats" }), role: "creator" };
});

async function buy(user: { id: string; role: "brand" | "creator" }, product: "featured_listing" | "creator_premium" | "brand_premium", now: Date) {
  const start = await startPurchase(db, user, product, now);
  if (start.mode !== "simulated") throw new Error("expected simulated");
  return { start, result: await confirmPurchase(db, start.providerRef, { success: true, amountPkr: start.amountPkr }, now) };
}

describe("periods", () => {
  it("extends from the current end date when still active, otherwise from now", () => {
    const active = new Date(t0.getTime() + 10 * DAY);
    expect(extendPeriod(active, t0, 30).end.getTime()).toBe(t0.getTime() + 40 * DAY);
    expect(extendPeriod(new Date(t0.getTime() - DAY), t0, 30).end.getTime()).toBe(t0.getTime() + 30 * DAY);
    expect(extendPeriod(null, t0, 30).start).toEqual(t0);
  });
});

describe("purchases", () => {
  it("charges the plan prices and activates the right field", async () => {
    const f = await buy(creator, "featured_listing", t0);
    expect(f.start.amountPkr).toBe(500);
    const p = await buy(creator, "creator_premium", t0);
    expect(p.start.amountPkr).toBe(1_000);
    const b = await buy(brand, "brand_premium", t0);
    expect(b.start.amountPkr).toBe(2_500);
    const [cp] = await db.select().from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, creator.id));
    expect(cp.featuredUntil?.getTime()).toBe(t0.getTime() + 30 * DAY);
    expect(cp.premiumUntil?.getTime()).toBe(t0.getTime() + 30 * DAY);
  });

  it("buying twice stacks; a repeated callback does not", async () => {
    const first = await buy(creator, "featured_listing", t0);
    await confirmPurchase(db, first.start.mode === "simulated" ? first.start.providerRef : "", { success: true, amountPkr: 500 }, t0);
    await buy(creator, "featured_listing", new Date(t0.getTime() + 5 * DAY));
    const [cp] = await db.select().from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, creator.id));
    expect(cp.featuredUntil?.getTime()).toBe(t0.getTime() + 60 * DAY);
  });

  it("a failed payment activates nothing; wrong role or amount is rejected", async () => {
    const start = await startPurchase(db, creator, "creator_premium", t0);
    if (start.mode !== "simulated") throw new Error();
    expect((await confirmPurchase(db, start.providerRef, { success: false }, t0)).activated).toBe(false);
    const [cp] = await db.select().from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, creator.id));
    expect(cp.premiumUntil).toBeNull();
    await expect(startPurchase(db, creator, "brand_premium")).rejects.toThrow(/for brands/);
    const s2 = await startPurchase(db, brand, "brand_premium", t0);
    if (s2.mode !== "simulated") throw new Error();
    await expect(confirmPurchase(db, s2.providerRef, { success: true, amountPkr: 1 })).rejects.toThrow(/expected/);
  });

  it("purchases never touch the escrow ledger", async () => {
    await buy(brand, "brand_premium", t0);
    expect(await db.select().from(s.ledgerEntries)).toHaveLength(0);
  });
});

describe("plan limits", () => {
  const campaign = { title: "Launch", niche: "Food" as const, type: "dedicated" as const, budgetPkr: 10_000 };

  it("free brands get 3 campaigns; premium brands are unlimited", async () => {
    for (let i = 0; i < 3; i++) await createCampaign(db, brand.id, campaign, t0);
    await expect(createCampaign(db, brand.id, campaign, t0)).rejects.toThrow(/Free accounts can create 3/);
    await buy(brand, "brand_premium", t0);
    await createCampaign(db, brand.id, campaign, new Date(t0.getTime() + DAY));
    expect((await campaignAllowance(db, brand.id, new Date(t0.getTime() + DAY))).used).toBe(4);
    // after expiry the limit applies again
    await expect(createCampaign(db, brand.id, campaign, new Date(t0.getTime() + 31 * DAY))).rejects.toThrow(/Free accounts/);
  });

  it("portfolio links: 6 free, 12 premium", async () => {
    const profile = { displayName: "Ali Eats", city: "Karachi", niches: ["Food" as const], dedicatedRatePkr: 1, ugcRatePkr: 1 };
    const links = (n: number) => Array.from({ length: n }, (_, i) => `https://example.com/${i}`);
    await updateCreatorProfile(db, creator.id, { ...profile, portfolioUrls: links(6) }, t0);
    await expect(updateCreatorProfile(db, creator.id, { ...profile, portfolioUrls: links(7) }, t0)).rejects.toThrow(/up to 6/);
    await buy(creator, "creator_premium", t0);
    await updateCreatorProfile(db, creator.id, { ...profile, portfolioUrls: links(12) }, t0);
  });

  it("on-demand re-check is premium-only and limited to once a day", async () => {
    await expect(recheckAuthenticityNow(db, creator.id, t0)).rejects.toThrow(/Creator Premium/);
    await buy(creator, "creator_premium", t0);
    await recheckAuthenticityNow(db, creator.id, t0);
    // recompute stamps the real clock, so test the cooldown relative to that
    const [cp] = await db.select().from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, creator.id));
    await expect(recheckAuthenticityNow(db, creator.id, new Date(cp.authenticityCheckedAt!.getTime() + 3_600_000))).rejects.toThrow(/re-check again/);
  });
});

describe("re-checks keep human review decisions", () => {
  it("a cleared creator stays cleared when the same flags come back", async () => {
    const { addSelfReportedStats, recomputeAuthenticity, reviewAuthenticityReport } = await import("@/lib/services/creators");
    const [admin] = await db.insert(s.users).values({ email: "a@il.pk", passwordHash: "x", name: "A", role: "admin" }).returning();
    // very low engagement → flagged
    await addSelfReportedStats(db, creator.id, { platform: "instagram", handle: "ali", followers: 100_000, avgViews: 30_000, avgLikes: 150, avgComments: 5, evidenceUrl: "https://x.pk/s", sampleComments: "" });
    const [pending] = await db.select().from(s.authenticityReports).where(eq(s.authenticityReports.reviewStatus, "pending"));
    expect(pending).toBeTruthy();
    await reviewAuthenticityReport(db, admin.id, pending.id, "cleared", "Verified with the creator");
    const r = await recomputeAuthenticity(db, creator.id);
    expect(r.score).toBeGreaterThanOrEqual(75);
    const reports = await db.select().from(s.authenticityReports).where(eq(s.authenticityReports.reviewStatus, "pending"));
    expect(reports).toHaveLength(0);
  });
});
