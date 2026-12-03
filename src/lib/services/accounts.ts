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

// ---------- settings ----------

export async function updateName(db: DB, userId: string, name: string) {
  const n = z.string().trim().min(2, "Enter your name").max(80).parse(name);
  await db.update(s.users).set({ name: n }).where(eq(s.users.id, userId));
}

export async function changePassword(db: DB, userId: string, current: string, next: string) {
  const [u] = await db.select().from(s.users).where(eq(s.users.id, userId));
  if (!u || !(await bcrypt.compare(current, u.passwordHash))) throw new UserError("Your current password is wrong");
  if (next.length < 8) throw new UserError("New password must be at least 8 characters");
  if (next === current) throw new UserError("New password must be different from the current one");
  await db.update(s.users).set({ passwordHash: await bcrypt.hash(next, 10) }).where(eq(s.users.id, userId));
}

export const brandProfileSchema = z.object({
  companyName: z.string().trim().min(2, "Enter your company name").max(80),
  industry: z.string().trim().max(60).default(""),
  city: z.string().trim().max(60).default(""),
  website: z.union([z.literal(""), z.string().trim().url("Website must start with https://")]).default(""),
  about: z.string().trim().max(1500).default(""),
});

export async function updateBrandProfile(db: DB, userId: string, input: z.input<typeof brandProfileSchema>) {
  const d = brandProfileSchema.parse(input);
  await db
    .update(s.brandProfiles)
    .set({ companyName: d.companyName, industry: d.industry || null, city: d.city || null, website: d.website || null, about: d.about })
    .where(eq(s.brandProfiles.userId, userId));
}
