import Link from "next/link";
import { eq } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { listBookings } from "@/lib/services/queries";
import { creatorBalance } from "@/lib/services/wallet";
import { ActionForm } from "@/components/action-form";
import { BookingList } from "@/components/booking-list";
import { AuthenticityBadge, Card, Field, Input, Notice, Page, Pkr, Stat } from "@/components/ui";
import { withdraw } from "./actions";

export const metadata = { title: "Creator dashboard" };

export default async function CreatorDashboard() {
  const u = await requireUser("creator");
  const db = await getDb();
  const [profile] = await db.select().from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, u.id));
  const accounts = await db.select().from(s.socialAccounts).where(eq(s.socialAccounts.creatorId, u.id));
  const bookings = await listBookings(db, { creatorId: u.id });
  const wallet = await creatorBalance(db, u.id);
  const offers = bookings.filter((b) => b.status === "proposed");

  const todo = [
    profile.niches.length === 0 && <Link href="/creator/profile">Choose your niches</Link>,
    (profile.dedicatedRatePkr === 0 || profile.ugcRatePkr === 0) && <Link href="/creator/profile">Set your rates</Link>,
    accounts.length === 0 && <Link href="/creator/accounts">Link at least one social account</Link>,
  ].filter(Boolean);

  return (
    <Page title={`Hi, ${profile.displayName}`} subtitle={<>Authenticity: <AuthenticityBadge score={profile.authenticityScore} confidence={profile.authenticityConfidence} /></>}>
      {todo.length > 0 && (
        <div className="mb-6">
          <Notice tone="warn">
            Brands can&apos;t find you until your profile is complete:{" "}
            {todo.map((t, i) => (
              <span key={i} className="underline">
                {t}
                {i < todo.length - 1 ? " · " : ""}
              </span>
            ))}
          </Notice>
        </div>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Available to withdraw" value={<Pkr v={wallet.available} />} />
        <Stat label="Held in escrow for you" value={<Pkr v={wallet.inEscrow} />} hint="Paid out as each milestone is approved" />
        <Stat label="Total earned" value={<Pkr v={wallet.earned} />} hint={<Link href="/creator/earnings" className="text-brand underline">See full history</Link>} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {offers.length > 0 && (
            <Card title={`New offers (${offers.length})`}>
              <BookingList rows={offers} perspective="creator" />
            </Card>
          )}
          <Card title="Your bookings">
            <BookingList rows={bookings.filter((b) => b.status !== "proposed")} perspective="creator" />
          </Card>
        </div>
        <Card title="Withdraw earnings">
          <ActionForm action={withdraw} submitLabel="Request payout">
            <Field label="Amount (PKR)">
              <Input name="amountPkr" type="number" min={500} max={wallet.available} required />
            </Field>
            <Field label="Send to" hint="JazzCash / Easypaisa number, or bank IBAN">
              <Input name="method" placeholder="JazzCash 03xx-xxxxxxx" required />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </Page>
  );
}
