"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb, schema as s } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { confirmPayment, startPayment } from "@/lib/services/bookings";
import { jazzCashConfig } from "@/lib/payments/jazzcash";
import { str, toActionError } from "@/lib/action-state";
import type { CheckoutState } from "@/components/checkout-button";

export async function beginPayment(_: CheckoutState, fd: FormData): Promise<CheckoutState> {
  const u = await requireUser("brand");
  try {
    return { start: await startPayment(await getDb(), u, str(fd, "bookingId")) };
  } catch (e) {
    return toActionError(e);
  }
}

/** Test mode only: stands in for the JazzCash callback. */
export async function simulateResult(fd: FormData) {
  const u = await requireUser("brand");
  if (jazzCashConfig()) throw new Error("Simulated payments are disabled when JazzCash is configured");
  const db = await getDb();
  const ref = str(fd, "providerRef");
  const [p] = await db
    .select({ provider: s.payments.provider, bookingId: s.payments.bookingId, amountPkr: s.payments.amountPkr, brandId: s.bookings.brandId })
    .from(s.payments)
    .innerJoin(s.bookings, eq(s.bookings.id, s.payments.bookingId))
    .where(eq(s.payments.providerRef, ref));
  if (!p || p.provider !== "simulated" || p.brandId !== u.id) throw new Error("Payment not found");
  const success = str(fd, "outcome") === "success";
  await confirmPayment(db, ref, success ? { success, amountPkr: p.amountPkr, code: "000", message: "Simulated success" } : { success, code: "999", message: "Simulated failure" });
  redirect(`/bookings/${p.bookingId}${success ? "" : "?payment=failed"}`);
}
