"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { resolveDispute } from "@/lib/services/bookings";
import { markOwnershipVerified, reviewAuthenticityReport } from "@/lib/services/creators";
import { processPayout } from "@/lib/services/wallet";
import { str, toActionError, type ActionState } from "@/lib/action-state";

async function run(fn: (adminId: string) => Promise<string>): Promise<ActionState> {
  const u = await requireUser("admin");
  try {
    const ok = await fn(u.id);
    revalidatePath("/admin");
    return { ok };
  } catch (e) {
    return toActionError(e);
  }
}

export async function resolveDisputeAction(_: ActionState, fd: FormData) {
  return run(async (adminId) => {
    await resolveDispute(await getDb(), { id: adminId, role: "admin" }, str(fd, "disputeId"), Number(str(fd, "creatorPct")), str(fd, "note"));
    return "Dispute resolved and funds moved.";
  });
}

export async function reviewReportAction(_: ActionState, fd: FormData) {
  return run(async (adminId) => {
    const decision = str(fd, "decision") === "confirmed" ? "confirmed" : "cleared";
    await reviewAuthenticityReport(await getDb(), adminId, str(fd, "reportId"), decision, str(fd, "note"));
    return decision === "confirmed" ? "Marked as fake engagement." : "Cleared.";
  });
}

export async function verifyAccountAction(_: ActionState, fd: FormData) {
  return run(async () => {
    await markOwnershipVerified(await getDb(), str(fd, "accountId"));
    return "Ownership verified.";
  });
}

export async function payoutAction(_: ActionState, fd: FormData) {
  return run(async () => {
    const paid = str(fd, "decision") === "paid";
    await processPayout(await getDb(), str(fd, "payoutId"), paid, str(fd, "reference"));
    return paid ? "Payout recorded." : "Payout rejected.";
  });
}

export async function markHandledAction(_: ActionState, fd: FormData) {
  const { markContactHandled } = await import("@/lib/services/contact");
  const r = await run(async () => {
    await markContactHandled(await getDb(), str(fd, "id"));
    return "Marked as handled.";
  });
  revalidatePath("/admin/inbox");
  return r;
}

export async function runJobsAction() {
  const { runAutoReleases } = await import("@/lib/services/bookings");
  const { refreshAllAuthenticity } = await import("@/lib/services/creators");
  return run(async () => {
    const db = await getDb();
    const released = await runAutoReleases(db, new Date());
    const rescored = await refreshAllAuthenticity(db);
    return `Auto-approved ${released} submission${released === 1 ? "" : "s"}; re-scored ${rescored} creators.`;
  });
}

export async function resetDemoAction(_: ActionState, fd: FormData) {
  if (str(fd, "confirm") !== "RESET") return { error: 'Type RESET to confirm.' };
  const { ensureAdmin, seedDemo, wipeAll } = await import("@/lib/demo/seed");
  const r = await run(async () => {
    const db = await getDb();
    await wipeAll(db);
    await ensureAdmin(db, { username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD });
    const n = await seedDemo(db);
    return `Demo data reloaded: ${n.brands} brands, ${n.creators} creators, ${n.bookings} bookings.`;
  });
  revalidatePath("/", "layout");
  return r;
}
