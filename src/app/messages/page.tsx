import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { inbox } from "@/lib/services/queries";
import { Card, Empty, Page, StatusBadge, cx, date } from "@/components/ui";

export const metadata = { title: "Messages" };

export default async function Messages() {
  const u = await requireUser("brand", "creator");
  const rows = await inbox(await getDb(), u.id);
  return (
    <Page title="Messages" subtitle="Each booking has its own conversation, so the brief, the work and the chat stay together.">
      <Card>
        {rows.length === 0 ? (
          <Empty>No conversations yet. They start when a booking is created.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r) => {
              const other = u.id === r.brandId ? r.creatorName : r.brandName;
              return (
                <li key={r.bookingId}>
                  <Link href={`/bookings/${r.bookingId}`} className="flex gap-4 py-3 hover:bg-canvas">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand-dark" aria-hidden>
                      {other.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{other}</span>
                        <span className="text-xs text-ink-soft">· {r.title}</span>
                        <StatusBadge status={r.status} />
                      </div>
                      <p className={cx("truncate text-sm", r.lastFromSystem ? "italic text-ink-soft" : "")}>{r.lastBody ?? "No messages yet"}</p>
                    </div>
                    <div className="shrink-0 text-right text-xs text-ink-soft">
                      {date(r.lastAt)}
                      {Number(r.count) > 0 && <div>{r.count} message{Number(r.count) === 1 ? "" : "s"}</div>}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </Page>
  );
}
