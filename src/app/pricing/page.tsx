import { COMMISSION_RATE, splitRelease } from "@/lib/domain/money";
import { LIMITS, PRODUCTS, type Product } from "@/lib/domain/products";
import { ButtonLink, Card, Page, Pkr } from "@/components/ui";

export const metadata = { title: "Pricing" };

const EXAMPLES = [5_000, 10_000, 25_000, 50_000];

export default function Pricing() {
  const pct = Math.round(COMMISSION_RATE * 100);
  return (
    <Page title="Pricing" subtitle="Free to join. We only earn when a booking is completed.">
      <Card title={`${pct}% commission on completed bookings`}>
        <p className="text-sm text-ink-soft">
          Brands pay the creator&apos;s price, nothing extra. When each milestone is released, InfluenceLink keeps {pct}% and the creator gets {100 - pct}%. If work is refunded, no commission is charged.
        </p>
        <table className="mt-4 w-full max-w-lg text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-soft">
              <th className="py-2 font-medium">Booking</th>
              <th className="py-2 font-medium">Creator receives</th>
              <th className="py-2 font-medium">InfluenceLink fee</th>
            </tr>
          </thead>
          <tbody>
            {EXAMPLES.map((v) => {
              const { creator, commission } = splitRelease(v);
              return (
                <tr key={v} className="border-b border-line last:border-0">
                  <td className="py-2"><Pkr v={v} /></td>
                  <td className="py-2"><Pkr v={creator} /></td>
                  <td className="py-2"><Pkr v={commission} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Optional extras</h2>
      <div className="grid gap-6 md:grid-cols-3">
        {(Object.keys(PRODUCTS) as Product[]).map((p) => (
          <Card key={p} title={PRODUCTS[p].name}>
            <div className="text-2xl font-bold"><Pkr v={PRODUCTS[p].pricePkr} /></div>
            <div className="text-xs text-ink-soft">per {PRODUCTS[p].days} days · for {PRODUCTS[p].role}s · no auto-renewal</div>
            <ul className="mt-4 space-y-1.5 text-sm">
              {PRODUCTS[p].perks.map((perk) => <li key={perk}>✓ {perk}</li>)}
            </ul>
          </Card>
        ))}
      </div>

      <Card title="What's free" className="mt-6">
        <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
          <li>✓ Unlimited search and creator profiles</li>
          <li>✓ Escrow protection on every booking</li>
          <li>✓ Fake-engagement checks on every creator</li>
          <li>✓ Messaging, contracts, reviews and disputes</li>
          <li>✓ {LIMITS.free.campaigns} campaigns with top-{LIMITS.free.recommendations} recommendations (brands)</li>
          <li>✓ {LIMITS.free.portfolioLinks} portfolio links and monthly score re-checks (creators)</li>
        </ul>
        <p className="mt-4 text-xs text-ink-soft">Paying never changes how creators are scored. &quot;Featured&quot; is a labelled placement that only breaks ties between equally good matches.</p>
      </Card>

      <div className="mt-8 flex gap-3">
        <ButtonLink href="/signup">Create a free account</ButtonLink>
      </div>
    </Page>
  );
}
