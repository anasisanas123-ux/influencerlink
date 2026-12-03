import { eq } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { purchaseHistory } from "@/lib/services/purchases";
import { PRODUCTS, isActive, type Product } from "@/lib/domain/products";
import { CheckoutButton } from "@/components/checkout-button";
import { Badge, Card, Notice, Page, Pkr, date } from "@/components/ui";
import { beginPurchase, simulatePurchase } from "./actions";

export const metadata = { title: "Upgrade" };

export default async function UpgradePage({ searchParams }: PageProps<"/upgrade">) {
  const u = await requireUser("brand", "creator");
  const sp = await searchParams;
  const db = await getDb();
  const now = new Date();

  let until: Partial<Record<Product, Date | null>>;
  if (u.role === "brand") {
    const [b] = await db.select({ premiumUntil: s.brandProfiles.premiumUntil }).from(s.brandProfiles).where(eq(s.brandProfiles.userId, u.id));
    until = { brand_premium: b?.premiumUntil ?? null };
  } else {
    const [c] = await db.select({ featuredUntil: s.creatorProfiles.featuredUntil, premiumUntil: s.creatorProfiles.premiumUntil }).from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, u.id));
    until = { featured_listing: c?.featuredUntil ?? null, creator_premium: c?.premiumUntil ?? null };
  }
  const products = (Object.keys(PRODUCTS) as Product[]).filter((p) => PRODUCTS[p].role === u.role);
  const history = await purchaseHistory(db, u.id);
  const activated = typeof sp.activated === "string" && sp.activated in PRODUCTS ? PRODUCTS[sp.activated as Product] : null;

  return (
    <Page
      title="Upgrade"
      subtitle={u.role === "creator" ? "Get noticed by more brands. Your 15% booking commission stays the same." : "Run more campaigns and see more recommendations."}
    >
      {activated && <div className="mb-6"><Notice tone="good">{activated.name} is active. Thank you!</Notice></div>}
      {sp.failed && <div className="mb-6"><Notice tone="bad">The payment did not go through. You were not charged.</Notice></div>}

      <div className="grid gap-6 md:grid-cols-2">
        {products.map((p) => {
          const info = PRODUCTS[p];
          const active = isActive(until[p], now);
          return (
            <Card key={p} title={info.name} actions={active ? <Badge tone="good">Active until {date(until[p])}</Badge> : null}>
              <div className="mb-4 text-2xl font-bold">
                <Pkr v={info.pricePkr} /> <span className="text-sm font-normal text-ink-soft">/ {info.days} days</span>
              </div>
              <ul className="mb-5 space-y-1.5 text-sm">
                {info.perks.map((perk) => <li key={perk}>✓ {perk}</li>)}
              </ul>
              <CheckoutButton
                label={active ? `Extend ${info.days} days` : `Buy for PKR ${info.pricePkr.toLocaleString("en-PK")}`}
                variant={active ? "secondary" : "primary"}
                hidden={{ product: p }}
                begin={beginPurchase}
                simulate={simulatePurchase}
              />
              {active && <p className="mt-2 text-xs text-ink-soft">Extending adds {info.days} days after your current end date.</p>}
            </Card>
          );
        })}
      </div>

      <p className="mt-6 text-xs text-ink-soft">
        One-off payments, no automatic renewal. Paid placements never change how creators are scored. &quot;Featured&quot; only labels a profile and breaks ties between equally good matches.
      </p>

      {history.length > 0 && (
        <Card title="Your purchases" className="mt-6">
          <ul className="divide-y divide-line text-sm">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{PRODUCTS[h.product].name}</span>
                <span className="text-ink-soft">{date(h.periodStart)} – {date(h.periodEnd)}</span>
                <Pkr v={h.amountPkr} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </Page>
  );
}
