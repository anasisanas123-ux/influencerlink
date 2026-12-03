"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { registerUser, verifyLogin } from "@/lib/services/accounts";
import { createSession, destroySession } from "@/lib/session";
import { str, toActionError, type ActionState } from "@/lib/action-state";

export async function signup(_: ActionState, fd: FormData): Promise<ActionState> {
  let role: string;
  try {
    const db = await getDb();
    role = str(fd, "role");
    const id = await registerUser(db, {
      role: role as "brand" | "creator",
      name: str(fd, "name"),
      email: str(fd, "email"),
      password: str(fd, "password"),
      publicName: str(fd, "publicName"),
      city: str(fd, "city"),
    });
    await createSession(id);
  } catch (e) {
    return toActionError(e);
  }
  redirect(role === "creator" ? "/creator/profile?welcome=1" : "/brand");
}

export async function login(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const db = await getDb();
    const id = await verifyLogin(db, str(fd, "email"), str(fd, "password"));
    await createSession(id);
  } catch (e) {
    return toActionError(e);
  }
  redirect("/dashboard");
}

export async function logout() {
  await destroySession();
  redirect("/");
}
