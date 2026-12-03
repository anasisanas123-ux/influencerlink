import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";

export default async function Dashboard() {
  const u = await requireUser();
  redirect(u.role === "admin" ? "/admin" : u.role === "brand" ? "/brand" : "/creator");
}
