"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { changePassword, updateBrandProfile, updateName } from "@/lib/services/accounts";
import { str, toActionError, type ActionState } from "@/lib/action-state";

export async function saveName(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  try {
    await updateName(await getDb(), u.id, str(fd, "name"));
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/", "layout");
  return { ok: "Name updated." };
}

export async function savePassword(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  if (str(fd, "next") !== str(fd, "confirm")) return { error: "The new passwords don't match" };
  try {
    await changePassword(await getDb(), u.id, str(fd, "current"), str(fd, "next"));
  } catch (e) {
    return toActionError(e);
  }
  return { ok: "Password changed." };
}

export async function saveBrand(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser("brand");
  try {
    await updateBrandProfile(await getDb(), u.id, {
      companyName: str(fd, "companyName"),
      industry: str(fd, "industry"),
      city: str(fd, "city"),
      website: str(fd, "website"),
      about: str(fd, "about"),
    });
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath(`/brands/${u.id}`);
  return { ok: "Company profile saved." };
}
