"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import * as bk from "@/lib/services/bookings";
import { bool, str, toActionError, type ActionState } from "@/lib/action-state";

const refresh = (id: string) => revalidatePath(`/bookings/${id}`);

export async function createBookingAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser("brand");
  let id: string;
  try {
    id = await bk.createBooking(await getDb(), u, {
      creatorId: str(fd, "creatorId"),
      campaignId: str(fd, "campaignId"),
      title: str(fd, "title"),
      type: str(fd, "type") as "ugc",
      platform: str(fd, "platform") as "instagram",
      niche: str(fd, "niche"),
      brief: str(fd, "brief"),
      hashtags: str(fd, "hashtags"),
      mentions: str(fd, "mentions"),
      mustShowProduct: bool(fd, "mustShowProduct"),
      minLiveDays: str(fd, "minLiveDays") || 30,
      pricingModel: str(fd, "pricingModel") as "flat",
      basePkr: str(fd, "basePkr"),
      bonusPer1kViewsPkr: str(fd, "bonusPer1kViewsPkr") || 0,
      bonusCapPkr: str(fd, "bonusCapPkr") || 0,
      bonusMeasureAfterDays: str(fd, "bonusMeasureAfterDays") || 7,
      usageRights: bool(fd, "usageRights"),
      usageRightsFeePkr: str(fd, "usageRightsFeePkr") || 0,
      autoReleaseDays: str(fd, "autoReleaseDays") || 5,
      deliverBy: str(fd, "deliverBy"),
    });
  } catch (e) {
    return toActionError(e);
  }
  redirect(`/bookings/${id}`);
}

/** Shared wrapper: auth, expected-error handling, page refresh. */
async function run(fd: FormData, fn: (u: Awaited<ReturnType<typeof requireUser>>) => Promise<string>): Promise<ActionState> {
  const u = await requireUser();
  try {
    const ok = await fn(u);
    refresh(str(fd, "bookingId"));
    return { ok };
  } catch (e) {
    return toActionError(e);
  }
}
const db = getDb;
const mid = (fd: FormData) => str(fd, "milestoneId");
const bid = (fd: FormData) => str(fd, "bookingId");

export async function accept(_: ActionState, fd: FormData) {
  return run(fd, async (u) => (await bk.acceptBooking(await db(), u, bid(fd)), "Accepted. The brand will now fund escrow."));
}
export async function cancel(_: ActionState, fd: FormData) {
  return run(fd, async (u) => (await bk.declineOrCancel(await db(), u, bid(fd)), "Booking closed."));
}
export async function approve(_: ActionState, fd: FormData) {
  return run(fd, async (u) => (await bk.approveMilestone(await db(), u, mid(fd)), "Approved and paid out."));
}
export async function revise(_: ActionState, fd: FormData) {
  return run(fd, async (u) => (await bk.requestRevision(await db(), u, mid(fd), str(fd, "feedback")), "Changes requested."));
}
export async function dispute(_: ActionState, fd: FormData) {
  return run(fd, async (u) => (await bk.openDispute(await db(), u, mid(fd), str(fd, "reason")), "Dispute opened. The InfluenceLink team will review it."));
}
export async function reportViews(_: ActionState, fd: FormData) {
  return run(fd, async (u) => (await bk.reportBonusViews(await db(), u, mid(fd), Number(str(fd, "views")), str(fd, "evidenceUrl")), "Views reported."));
}
export async function measureViews(_: ActionState, fd: FormData) {
  return run(fd, async (u) => (await bk.measureBonusFromApi(await db(), u, mid(fd)), "Bonus settled from YouTube."));
}
export async function withdrawAction(_: ActionState, fd: FormData) {
  return run(fd, async (u) => (await bk.withdrawFromBooking(await db(), u, bid(fd)), "You withdrew. Remaining funds go back to the brand."));
}
export async function sendMessage(_: ActionState, fd: FormData) {
  return run(fd, async (u) => (await bk.postMessage(await db(), u, bid(fd), str(fd, "body")), "Sent."));
}
export async function review(_: ActionState, fd: FormData) {
  return run(fd, async (u) => (await bk.leaveReview(await db(), u, bid(fd), Number(str(fd, "rating")), str(fd, "comment")), "Thanks for the review!"));
}

export async function submitWorkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser("creator");
  try {
    const r = await bk.submitWork(await db(), u, mid(fd), {
      url: str(fd, "url"),
      notes: str(fd, "notes"),
      productShown: bool(fd, "productShown"),
      tagsAndDisclosure: bool(fd, "tagsAndDisclosure"),
      rawFilesIncluded: bool(fd, "rawFilesIncluded"),
      force: bool(fd, "force"),
    });
    refresh(bid(fd));
    if (!r.submitted) {
      const problems = r.checks.filter((c) => c.status === "fail").map((c) => c.detail).join(" ");
      return { error: `Not submitted. Fix these first: ${problems} If you believe a check is wrong, tick "Submit anyway" and explain in the notes.` };
    }
    return { ok: "Submitted. The brand has been notified." };
  } catch (e) {
    return toActionError(e);
  }
}
