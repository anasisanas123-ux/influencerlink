import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { getBrand } from "@/lib/services/queries";
import { Badge, Card, Empty, Page, Stat, date } from "@/components/ui";

export default async function BrandPage({ params }: PageProps<"/brands/[id]">) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const b = await getBrand(await getDb(), id);
  if (!b) notFound();

  return (
    <Page
      title={b.companyName}
      subtitle={
        <>
          {[b.industry, b.city].filter(Boolean).join(" · ") || "Brand"}
          {b.premium && <> · <Badge tone="good">Premium brand</Badge></>}
          {b.website && <> · <a href={b.website} target="_blank" rel="noopener noreferrer nofollow" className="text-brand hover:underline">Website</a></>}
        </>
      }
    >
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Rating from creators" value={b.avg != null ? `★ ${b.avg.toFixed(1)}` : "—"} hint={`${b.reviews.length} review${b.reviews.length === 1 ? "" : "s"}`} />
        <Stat label="Completed bookings" value={b.stats.completed} />
        <Stat label="Creators worked with" value={b.stats.creators} />
        <Stat label="Disputes" value={b.stats.disputes} hint="Opened on any of their bookings" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="About">
            <p className="whitespace-pre-line text-sm">{b.about || "This brand hasn't written a description yet."}</p>
          </Card>
          <Card title="What creators say">
            {b.reviews.length === 0 ? (
              <Empty>No reviews yet.</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {b.reviews.map((r, i) => (
                  <li key={i} className="py-3 text-sm">
                    <div className="flex justify-between">
                      <Link href={`/creators/${r.fromId}`} className="font-medium text-brand hover:underline">{r.from}</Link>
                      <span className="text-amber-600">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
                    </div>
                    {r.comment && <p className="mt-1 text-ink-soft">{r.comment}</p>}
                    <div className="mt-1 text-xs text-ink-soft">{date(r.createdAt)}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <Card title="Creators they've worked with">
          {b.worked.length === 0 ? (
            <p className="text-sm text-ink-soft">None yet.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {b.worked.map((c) => (
                <li key={c.id}><Link href={`/creators/${c.id}`} className="text-brand hover:underline">{c.name}</Link></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </Page>
  );
}
