import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "../db/connect";
import * as s from "../db/schema";
import { assert } from "./errors";

export const CONTACT_TOPICS = ["General question", "Brand enquiry", "Creator support", "Payment or refund", "Report a problem"] as const;

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  topic: z.enum(CONTACT_TOPICS),
  message: z.string().trim().min(10, "Write at least 10 characters").max(3000),
});

export async function submitContact(db: DB, input: z.input<typeof contactSchema>) {
  await db.insert(s.contactMessages).values(contactSchema.parse(input));
}

export async function listContactMessages(db: DB) {
  return db.select().from(s.contactMessages).orderBy(s.contactMessages.handled, desc(s.contactMessages.createdAt)).limit(200);
}

export async function markContactHandled(db: DB, id: string) {
  const [row] = await db.update(s.contactMessages).set({ handled: true }).where(eq(s.contactMessages.id, id)).returning({ id: s.contactMessages.id });
  assert(row, "Message not found");
}
