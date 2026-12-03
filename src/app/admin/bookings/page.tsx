import Link from "next/link";
import { getDb, schema as s } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { adminBookings } from "@/lib/services/queries";
import { AdminNav } from "@/components/admin-nav";
import { Card, Empty, PLATFORM_LABEL, Page, Pkr, StatusBadge, cx, date } from "@/components/ui";

export const metadata = { title: "All bookings" };

const STATUSES = s.bookingStatusEnum.enumValues;

export default async function AdminBookings({ searchParams }: PageProps<"/admin/bookings">) {
  await requireUser("admin");
  const sp = await searchParams;
  const status = STATUSES.find((x) => x === sp.status);
  const rows = await adminBookings(await getDb(), status);
  return (
    <Page title="All bookings" subtitle={`${rows.length} shown`}>
      <AdminNav active="/admin/bookings" />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {[undefined, ...STATUSES].map((x) => (
          <Link key={x ?? "all"} href={x ? `/admin/bookings?status=${x}` : "/admin/bookings"} className={cx("rounded-full px-3 py-1 ring-1 ring-inset", x === status ? "bg-brand text-white ring-brand" : "bg-white ring-line hover:bg-canvas")}>
            {x ? x.replace(/_/g, " ") : "all"}
          </Link>
        ))}
      </div>
      <Card>
        {rows.length === 0 ? <Empty>No bookings.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-soft">
                  <th className="py-2 pr-3 font-medium">Booking</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 text-right font-medium">Value</th>
                  <th className="py-2 pr-3 text-right font-medium">In escrow</th>
                  <th className="py-2 font-medium">Created</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="py-2 pr-3">
                      <Link href={`/bookings/${r.id}`} className="font-medium text-brand hover:underline">{r.title}</Link>
                      <div className="text-xs text-ink-soft">{r.brandName} × {r.creatorName} · {r.type === "ugc" ? "UGC" : "Post"} · {PLATFORM_LABEL[r.platform]}</div>
                    </td>
                    <td className="py-2 pr-3"><StatusBadge status={r.status} /></td>
                    <td className="py-2 pr-3 text-right"><Pkr v={Number(r.total)} /></td>
                    <td className="py-2 pr-3 text-right"><Pkr v={Number(r.held)} /></td>
                    <td className="py-2 text-xs text-ink-soft">{date(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Page>
  );
}
