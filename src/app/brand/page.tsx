import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { listBookings, listCampaigns } from "@/lib/services/queries";
import { BookingList } from "@/components/booking-list";
import { ButtonLink, Card, Empty, PLATFORM_LABEL, Page, Pkr, Stat } from "@/components/ui";

export const metadata = { title: "Brand dashboard" };

export default async function BrandDashboard() {
  const u = await requireUser("brand");
  const db = await getDb();
  const [bookings, campaigns] = await Promise.all([listBookings(db, { brandId: u.id }), listCampaigns(db, u.id)]);
  const active = bookings.filter((b) => b.status === "in_progress");
  const spent = bookings.filter((b) => ["in_progress", "completed"].includes(b.status)).reduce((s, b) => s + Number(b.total), 0);

  return (
    <Page title="Brand dashboard" actions={<><ButtonLink href="/creators" variant="secondary">Browse creators</ButtonLink><ButtonLink href="/brand/campaigns/new">New campaign</ButtonLink></>}>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Active bookings" value={active.length} />
        <Stat label="Waiting on you" value={bookings.reduce((s, b) => s + Number(b.needsAction), 0)} hint="Submissions to review, disputes" />
        <Stat label="Total booked" value={<Pkr v={spent} />} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Bookings" className="lg:col-span-2">
          <BookingList rows={bookings} perspective="brand" />
        </Card>
        <Card title="Campaigns">
          {campaigns.length === 0 ? (
            <Empty>Create a campaign to get creator recommendations.</Empty>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {campaigns.map((c) => (
                <li key={c.id}>
                  <Link href={`/brand/campaigns/${c.id}`} className="block py-3 hover:bg-canvas">
                    <div className="font-medium">{c.title}</div>
                    <div className="text-xs text-ink-soft">
                      {c.niche} · {c.platform ? PLATFORM_LABEL[c.platform] : "Any platform"} · {c.city ?? "Nationwide"} · up to <Pkr v={c.budgetPkr} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </Page>
  );
}
