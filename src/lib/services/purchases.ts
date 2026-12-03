/**
 * Buying paid extras. Uses the same checkout as escrow (JazzCash, or simulated in
 * test mode) but the money is platform revenue, so it is not written to the escrow ledger.
 */
import { and, desc, eq, sql } from "drizzle-orm";
import type { DB } from "../db/connect";
import * as s from "../db/schema";
import { LIMITS, PRODUCTS, extendPeriod, isActive, type Product } from "../domain/products";
import { buildCheckoutFields, jazzCashConfig, newTxnRef } from "../payments/jazzcash";
import type { CheckoutStart } from "./bookings";
import { recomputeAuthenticity } from "./creators";
import { assert } from "./errors";

type Actor = { id: string; role: "brand" | "creator" | "admin" };

export async function startPurchase(db: DB, user: Actor, product: Product, now = new Date()): Promise<CheckoutStart> {
  const p = PRODUCTS[product];
  assert(p, "Unknown product");
  assert(user.role === p.role, `${p.name} is for ${p.role}s`);
  const providerRef = newTxnRef(now);
  const cfg = jazzCashConfig();
  await db.insert(s.purchases).values({ userId: user.id, product, amountPkr: p.pricePkr, provider: cfg ? "jazzcash" : "simulated", providerRef });
  if (!cfg) return { mode: "simulated", providerRef, amountPkr: p.pricePkr };
  return {
    mode: "jazzcash",
    postUrl: cfg.postUrl,
    fields: buildCheckoutFields(cfg, { txnRefNo: providerRef, amountPkr: p.pricePkr, billReference: product.replace(/_/g, ""), description: `InfluenceLink ${p.name}`, now }),
  };
}

export async function isPurchaseRef(db: DB, providerRef: string): Promise<boolean> {
  const [row] = await db.select({ id: s.purchases.id }).from(s.purchases).where(eq(s.purchases.providerRef, providerRef));
  return Boolean(row);
}

/** Idempotent, like confirmPayment: a repeated callback never extends twice. */
export async function confirmPurchase(
  db: DB,
  providerRef: string,
  result: { success: boolean; amountPkr?: number; code?: string; raw?: Record<string, string> },
  now = new Date(),
): Promise<{ product: Product; activated: boolean }> {
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(s.purchases).where(eq(s.purchases.providerRef, providerRef));
    assert(p, "Unknown payment reference");
    if (p.status !== "initiated") return { product: p.product, activated: p.status === "succeeded" };
    if (!result.success) {
      await tx.update(s.purchases).set({ status: "failed", responseCode: result.code, raw: result.raw, completedAt: now }).where(and(eq(s.purchases.id, p.id), eq(s.purchases.status, "initiated")));
      return { product: p.product, activated: false };
    }
    if (result.amountPkr !== undefined && result.amountPkr !== p.amountPkr) throw new Error(`Purchase ${providerRef}: paid ${result.amountPkr}, expected ${p.amountPkr}`);

    const product = PRODUCTS[p.product];
    let currentUntil: Date | null;
    if (p.product === "brand_premium") {
      [{ until: currentUntil }] = await tx.select({ until: s.brandProfiles.premiumUntil }).from(s.brandProfiles).where(eq(s.brandProfiles.userId, p.userId));
    } else {
      const [cp] = await tx.select({ featured: s.creatorProfiles.featuredUntil, premium: s.creatorProfiles.premiumUntil }).from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, p.userId));
      currentUntil = p.product === "featured_listing" ? cp.featured : cp.premium;
    }
    const period = extendPeriod(currentUntil, now, product.days);

    const [marked] = await tx
      .update(s.purchases)
      .set({ status: "succeeded", periodStart: period.start, periodEnd: period.end, responseCode: result.code, raw: result.raw, completedAt: now })
      .where(and(eq(s.purchases.id, p.id), eq(s.purchases.status, "initiated")))
      .returning({ id: s.purchases.id });
    if (!marked) return { product: p.product, activated: true };

    if (p.product === "brand_premium") await tx.update(s.brandProfiles).set({ premiumUntil: period.end }).where(eq(s.brandProfiles.userId, p.userId));
    else if (p.product === "featured_listing") await tx.update(s.creatorProfiles).set({ featuredUntil: period.end }).where(eq(s.creatorProfiles.userId, p.userId));
    else await tx.update(s.creatorProfiles).set({ premiumUntil: period.end }).where(eq(s.creatorProfiles.userId, p.userId));
    return { product: p.product, activated: true };
  });
}

export async function purchaseHistory(db: DB, userId: string) {
  return db.select().from(s.purchases).where(and(eq(s.purchases.userId, userId), eq(s.purchases.status, "succeeded"))).orderBy(desc(s.purchases.completedAt)).limit(24);
}

// ---------- benefits ----------

export async function brandIsPremium(db: DB, brandId: string, now = new Date()) {
  const [b] = await db.select({ until: s.brandProfiles.premiumUntil }).from(s.brandProfiles).where(eq(s.brandProfiles.userId, brandId));
  return isActive(b?.until, now);
}

export async function creatorIsPremium(db: DB, creatorId: string, now = new Date()) {
  const [c] = await db.select({ until: s.creatorProfiles.premiumUntil }).from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, creatorId));
  return isActive(c?.until, now);
}

export async function campaignAllowance(db: DB, brandId: string, now = new Date()) {
  const premium = await brandIsPremium(db, brandId, now);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.campaigns).where(eq(s.campaigns.brandId, brandId));
  const limit = premium ? LIMITS.premium.campaigns : LIMITS.free.campaigns;
  return { premium, used: Number(n), limit, canCreate: Number(n) < limit };
}

/** Premium creators can re-check their authenticity score any time (once a day). */
export async function recheckAuthenticityNow(db: DB, creatorId: string, now = new Date()) {
  assert(await creatorIsPremium(db, creatorId, now), "Re-checking on demand is a Creator Premium feature. Free accounts are re-checked monthly.");
  const [c] = await db.select({ at: s.creatorProfiles.authenticityCheckedAt }).from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, creatorId));
  const next = c?.at ? c.at.getTime() + LIMITS.recheckCooldownHours * 3_600_000 : 0;
  assert(now.getTime() >= next, `You can re-check again after ${new Date(next).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })}`);
  return recomputeAuthenticity(db, creatorId);
}
