import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getBookingDetail } from "@/lib/services/queries";
import { Card, Page, Pkr } from "@/components/ui";
import { CheckoutButton } from "@/components/checkout-button";
import { beginPayment, simulateResult } from "./actions";

export const metadata = { title: "Fund escrow" };

export default async function PayPage({ params }: PageProps<"/bookings/[id]/pay">) {
  const u = await requireUser("brand");
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const d = await getBookingDetail(await getDb(), id);
  if (!d || d.b.brandId !== u.id) notFound();
  if (d.b.status !== "awaiting_payment") redirect(`/bookings/${id}`);
  const total = d.milestones.reduce((s, m) => s + m.amountPkr, 0);

  return (
    <Page title="Fund escrow" subtitle={`${d.b.title} with ${d.creatorName}`}>
      <Card className="max-w-xl">
        <ul className="mb-4 divide-y divide-line text-sm">
          {d.milestones.map((m) => (
            <li key={m.id} className="flex justify-between py-2">
              <span>{m.title}</span>
              <Pkr v={m.amountPkr} />
            </li>
          ))}
          <li className="flex justify-between py-2 font-semibold">
            <span>Total held in escrow</span>
            <Pkr v={total} />
          </li>
        </ul>
        <p className="mb-4 text-sm text-ink-soft">
          Each milestone is released to the creator only after you approve it, or automatically if you don&apos;t respond within {d.b.autoReleaseDays} days.
          Disputed amounts stay held until the InfluenceLink team decides.
        </p>
        <CheckoutButton label={`Pay PKR ${total.toLocaleString("en-PK")}`} hidden={{ bookingId: id }} begin={beginPayment} simulate={simulateResult} />
      </Card>
    </Page>
  );
}
