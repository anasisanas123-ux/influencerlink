"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { addSelfReportedStats, linkYoutube, updateCreatorProfile } from "@/lib/services/creators";
import { requestPayout } from "@/lib/services/wallet";
import { str, toActionError, type ActionState } from "@/lib/action-state";

export async function saveProfile(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser("creator");
  try {
    await updateCreatorProfile(await getDb(), u.id, {
      displayName: str(fd, "displayName"),
      bio: str(fd, "bio"),
      city: str(fd, "city"),
      niches: fd.getAll("niches").map(String) as never,
      languages: str(fd, "languages").split(",").map((l) => l.trim()).filter(Boolean),
      dedicatedRatePkr: Number(str(fd, "dedicatedRatePkr") || 0),
      ugcRatePkr: Number(str(fd, "ugcRatePkr") || 0),
      portfolioUrls: str(fd, "portfolioUrls").split("\n").map((l) => l.trim()).filter(Boolean),
    });
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/creator");
  return { ok: "Profile saved." };
}

export async function connectYoutube(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser("creator");
  try {
    const r = await linkYoutube(await getDb(), u.id, str(fd, "channel"));
    revalidatePath("/creator/accounts");
    return {
      ok: r.verified
        ? `Linked "${r.title}" and verified ownership.`
        : `Linked "${r.title}". To verify you own it, add ${r.code} to your channel description, then link again.`,
    };
  } catch (e) {
    return toActionError(e);
  }
}

export async function reportStats(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser("creator");
  try {
    await addSelfReportedStats(await getDb(), u.id, {
      platform: str(fd, "platform") as "instagram",
      handle: str(fd, "handle"),
      followers: str(fd, "followers"),
      avgViews: str(fd, "avgViews"),
      avgLikes: str(fd, "avgLikes"),
      avgComments: str(fd, "avgComments"),
      audiencePkPct: str(fd, "audiencePkPct") || undefined,
      evidenceUrl: str(fd, "evidenceUrl"),
      sampleComments: str(fd, "sampleComments"),
    });
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/creator/accounts");
  return { ok: "Stats saved and authenticity score updated." };
}

export async function withdraw(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser("creator");
  try {
    await requestPayout(await getDb(), u.id, { amountPkr: str(fd, "amountPkr"), method: str(fd, "method") });
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/creator");
  return { ok: "Payout requested. The InfluenceLink team sends it within 2 working days." };
}
