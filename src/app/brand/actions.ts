"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { createCampaign } from "@/lib/services/creators";
import { str, toActionError, type ActionState } from "@/lib/action-state";

export async function newCampaign(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser("brand");
  let id: string;
  try {
    id = await createCampaign(await getDb(), u.id, {
      title: str(fd, "title"),
      niche: str(fd, "niche") as never,
      type: str(fd, "type") as "ugc",
      platform: str(fd, "platform") as never,
      city: str(fd, "city"),
      budgetPkr: str(fd, "budgetPkr"),
      brief: str(fd, "brief"),
    });
  } catch (e) {
    return toActionError(e);
  }
  redirect(`/brand/campaigns/${id}`);
}
