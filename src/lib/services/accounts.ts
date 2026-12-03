import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "../db/connect";
import * as s from "../db/schema";
import { UserError } from "./errors";

export const registerSchema = z.object({
  role: z.enum(["brand", "creator"]),
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
  /** Company name (brands) or public display name (creators). */
  publicName: z.string().trim().min(2, "Enter a public name").max(80),
  city: z.string().trim().max(60).default(""),
});

export async function registerUser(db: DB, input: z.input<typeof registerSchema>): Promise<string> {
  const data = registerSchema.parse(input);
  const passwordHash = await bcrypt.hash(data.password, 10);
  return db.transaction(async (tx) => {
    const [existing] = await tx.select({ id: s.users.id }).from(s.users).where(eq(s.users.email, data.email));
    if (existing) throw new UserError("An account with this email already exists");
    const [u] = await tx
      .insert(s.users)
      .values({ email: data.email, passwordHash, name: data.name, role: data.role })
      .returning({ id: s.users.id });
    if (data.role === "brand") {
      await tx.insert(s.brandProfiles).values({ userId: u.id, companyName: data.publicName, city: data.city || null });
    } else {
      await tx.insert(s.creatorProfiles).values({ userId: u.id, displayName: data.publicName, city: data.city });
    }
    return u.id;
  });
}

/** Log in with an email address or a username. */
export async function verifyLogin(db: DB, login: string, password: string): Promise<string> {
  const id = login.trim().toLowerCase();
  const [u] = await db.select().from(s.users).where(id.includes("@") ? eq(s.users.email, id) : eq(s.users.username, id));
  // Compare against a dummy hash when the user is missing so timing doesn't reveal which emails exist.
  const ok = await bcrypt.compare(password, u?.passwordHash ?? "$2a$10$CwTycUXWue0Thq9StjUM0uJ8DPLKXt1FYlwYpQW2G1cUuS2bS4u2a");
  if (!u || !ok) throw new UserError("Wrong email or password");
  return u.id;
}
