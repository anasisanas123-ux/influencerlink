"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb, schema as s } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { confirmPurchase, recheckAuthenticityNow, startPurchase } from "@/lib/services/purchases";
import { jazzCashConfig } from "@/lib/payments/jazzcash";
import { PRODUCTS, type Product } from "@/lib/domain/products";
import { str, toActionError, type ActionState } from "@/lib/action-state";
import type { CheckoutState } from "@/components/checkout-button";

export async function beginPurchase(_: CheckoutState, fd: FormData): Promise<CheckoutState> {
  const u = await requireUser("brand", "creator");
  const product = str(fd, "product") as Product;
  if (!(product in PRODUCTS)) return { error: "Unknown product" };
  try {
    return { start: await startPurchase(await getDb(), u, product) };
  } catch (e) {
    return toActionError(e);
  }
}

/** Test mode only: stands in for the JazzCash callback. */
export async function simulatePurchase(fd: FormData) {
  const u = await requireUser("brand", "creator");
  if (jazzCashConfig()) throw new Error("Simulated payments are disabled when JazzCash is configured");
  const db = await getDb();
  const ref = str(fd, "providerRef");
  const [p] = await db.select().from(s.purchases).where(eq(s.purchases.providerRef, ref));
  if (!p || p.provider !== "simulated" || p.userId !== u.id) throw new Error("Purchase not found");
  const success = str(fd, "outcome") === "success";
  await confirmPurchase(db, ref, success ? { success, amountPkr: p.amountPkr, code: "000" } : { success, code: "999" });
  redirect(`/upgrade?${success ? "activated" : "failed"}=${p.product}`);
}

export async function recheckAction(): Promise<ActionState> {
  const u = await requireUser("creator");
  try {
    const r = await recheckAuthenticityNow(await getDb(), u.id);
    revalidatePath("/creator/accounts");
    return { ok: `Re-checked: your score is now ${r.score}/100.` };
  } catch (e) {
    return toActionError(e);
  }
}
