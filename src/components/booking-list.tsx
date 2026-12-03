import Link from "next/link";
import type { listBookings } from "@/lib/services/queries";
import { Badge, Empty, PLATFORM_LABEL, Pkr, StatusBadge, date } from "./ui";

export function BookingList({ rows, perspective }: { rows: Awaited<ReturnType<typeof listBookings>>; perspective: "brand" | "creator" }) {
  if (rows.length === 0) return <Empty>No bookings yet.</Empty>;
  return (
    <div className="divide-y divide-line">
      {rows.map((b) => (
        <Link key={b.id} href={`/bookings/${b.id}`} className="flex flex-wrap items-center gap-3 py-3 hover:bg-canvas">
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{b.title}</div>
            <div className="text-xs text-ink-soft">
              {perspective === "brand" ? b.creatorName : b.brandName} · {b.type === "ugc" ? "UGC" : "Dedicated post"} on {PLATFORM_LABEL[b.platform]} · {date(b.createdAt)}
            </div>
          </div>
          {Number(b.needsAction) > 0 && <Badge tone="warn">Needs attention</Badge>}
          <StatusBadge status={b.status} />
          <Pkr v={Number(b.total)} className="w-28 text-right text-sm" />
        </Link>
      ))}
    </div>
  );
}
