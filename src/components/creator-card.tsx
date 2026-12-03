import Link from "next/link";
import type { CreatorCard as Row } from "@/lib/services/queries";
import { AuthenticityBadge, Badge, PLATFORM_LABEL, Pkr, compact } from "./ui";

export function CreatorCard({ c, extra }: { c: Row; extra?: React.ReactNode }) {
  return (
    <Link href={`/creators/${c.userId}`} className="block rounded-xl border border-line bg-white p-4 shadow-sm transition hover:border-brand">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold">{c.displayName}</div>
          <div className="text-xs text-ink-soft">
            {c.city} · {c.niches.join(", ") || "No niche yet"}
          </div>
        </div>
        <div className="flex gap-1">
          {c.premium && <Badge tone="good">Pro</Badge>}
          {c.featured && <Badge tone="info">Featured</Badge>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {c.accounts.map((a) => (
          <Badge key={a.id}>
            {PLATFORM_LABEL[a.platform]} {a.latest ? compact(a.latest.followers) : ""}
          </Badge>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <AuthenticityBadge score={c.authenticityScore} confidence={c.authenticityConfidence} />
        {c.rating && <span className="text-xs text-ink-soft">★ {c.rating.avg.toFixed(1)} ({c.rating.n})</span>}
      </div>
      <div className="mt-3 flex gap-4 text-xs text-ink-soft">
        <span>Post <Pkr v={c.dedicatedRatePkr} className="font-medium text-ink" /></span>
        <span>UGC <Pkr v={c.ugcRatePkr} className="font-medium text-ink" /></span>
      </div>
      {extra}
    </Link>
  );
}
