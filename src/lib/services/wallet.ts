/**
 * Creator wallet. Balance = everything released to the creator − payouts requested/paid.
 * Payouts are sent manually by an admin (JazzCash disbursement needs a business
 * account; sandbox has no payout API), then recorded here with the transfer reference.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "../db/connect";
import * as s from "../db/schema";
import { UserError, assert } from "./errors";

export async function creatorBalance(db: DB, creatorId: string) {
  const [earned] = await db
    .select({ v: sql<number>`coalesce(sum(${s.ledgerEntries.amountPkr}), 0)::int` })
    .from(s.ledgerEntries)
    .innerJoin(s.bookings, eq(s.bookings.id, s.ledgerEntries.bookingId))
    .where(and(eq(s.bookings.creatorId, creatorId), eq(s.ledgerEntries.type, "release_creator")));
  const [out] = await db
    .select({ v: sql<number>`coalesce(sum(${s.payouts.amountPkr}), 0)::int` })
    .from(s.payouts)
    .where(and(eq(s.payouts.creatorId, creatorId), inArray(s.payouts.status, ["requested", "paid"])));
  const [held] = await db
    .select({
      v: sql<number>`coalesce(sum(case when ${s.ledgerEntries.type} = 'escrow_in' then ${s.ledgerEntries.amountPkr} else -${s.ledgerEntries.amountPkr} end), 0)::int`,
    })
    .from(s.ledgerEntries)
    .innerJoin(s.bookings, eq(s.bookings.id, s.ledgerEntries.bookingId))
    .where(eq(s.bookings.creatorId, creatorId));
  return { earned: Number(earned.v), available: Number(earned.v) - Number(out.v), inEscrow: Number(held.v) };
}

export const payoutSchema = z.object({
  amountPkr: z.coerce.number().int().min(500, "Minimum payout is PKR 500"),
  method: z.string().trim().min(8, "Enter your JazzCash/Easypaisa number or bank IBAN").max(80),
});

export async function requestPayout(db: DB, creatorId: string, input: z.input<typeof payoutSchema>) {
  const d = payoutSchema.parse(input);
  await db.transaction(async (tx) => {
    // Lock this creator's payout rows so two requests can't both pass the balance check.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${creatorId}))`);
    const bal = await creatorBalance(tx as unknown as DB, creatorId);
    if (d.amountPkr > bal.available) throw new UserError(`You can withdraw up to PKR ${bal.available.toLocaleString()}`);
    await tx.insert(s.payouts).values({ creatorId, amountPkr: d.amountPkr, method: d.method });
  });
}

export async function processPayout(db: DB, payoutId: string, paid: boolean, reference: string) {
  assert(!paid || reference.trim().length >= 4, "Enter the transfer reference");
  const [row] = await db
    .update(s.payouts)
    .set({ status: paid ? "paid" : "rejected", reference: reference.trim() || null, processedAt: new Date() })
    .where(and(eq(s.payouts.id, payoutId), eq(s.payouts.status, "requested")))
    .returning({ id: s.payouts.id });
  assert(row, "Payout already processed");
}
