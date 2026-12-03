import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runAutoReleases } from "@/lib/services/bookings";
import { refreshAllAuthenticity } from "@/lib/services/creators";

/**
 * Daily job (vercel.json → crons). Vercel calls it with `Authorization: Bearer $CRON_SECRET`.
 *  - every day: auto-approve submissions whose brand review window has passed
 *  - 1st of each month: refresh API stats and re-score every creator's authenticity
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const db = await getDb();
  const now = new Date();
  const released = await runAutoReleases(db, now);
  const rescored = now.getUTCDate() === 1 ? await refreshAllAuthenticity(db) : 0;
  return NextResponse.json({ released, rescored, at: now.toISOString() });
}
