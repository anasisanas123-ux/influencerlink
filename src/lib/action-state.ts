import { ZodError } from "zod";
import { UserError } from "./services/errors";
import { EscrowError } from "./domain/escrow";

export type ActionState = { error?: string; ok?: string; data?: unknown };

/** Turns expected errors into a message for the form; rethrows anything unexpected. */
export function toActionError(e: unknown): ActionState {
  if (e instanceof UserError || e instanceof EscrowError) return { error: e.message };
  if (e instanceof ZodError) return { error: e.issues.map((i) => i.message).join(" · ") };
  // Next.js uses thrown errors for redirect()/notFound(); let them through.
  throw e;
}

export const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
export const bool = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";
