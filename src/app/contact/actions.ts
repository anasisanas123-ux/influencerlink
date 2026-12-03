"use server";

import { getDb } from "@/lib/db";
import { submitContact } from "@/lib/services/contact";
import { str, toActionError, type ActionState } from "@/lib/action-state";

export async function sendContact(_: ActionState, fd: FormData): Promise<ActionState> {
  // Simple honeypot-free spam guard: reject obviously link-stuffed messages.
  const message = str(fd, "message");
  if ((message.match(/https?:\/\//g) ?? []).length > 3) return { error: "Please include at most three links." };
  try {
    await submitContact(await getDb(), { name: str(fd, "name"), email: str(fd, "email"), topic: str(fd, "topic") as never, message });
  } catch (e) {
    return toActionError(e);
  }
  return { ok: "Thanks! Your message has reached the InfluenceLink team." };
}
