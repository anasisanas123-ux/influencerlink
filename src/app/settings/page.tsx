import Link from "next/link";
import { eq } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { CITIES, NICHES } from "@/lib/services/creators";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, Page, Select, Textarea } from "@/components/ui";
import { saveBrand, saveName, savePassword } from "./actions";

export const metadata = { title: "Settings" };

export default async function Settings() {
  const u = await requireUser();
  const db = await getDb();
  const [brand] = u.role === "brand" ? await db.select().from(s.brandProfiles).where(eq(s.brandProfiles.userId, u.id)) : [];

  return (
    <Page title="Settings" subtitle={`Signed in as ${u.email}`}>
      <div className="grid gap-6 lg:grid-cols-2">
        {brand && (
          <Card title="Company profile" actions={<Link href={`/brands/${u.id}`} className="text-sm text-brand hover:underline">View public page</Link>} className="lg:row-span-2">
            <ActionForm action={saveBrand} submitLabel="Save company profile">
              <Field label="Company name"><Input name="companyName" defaultValue={brand.companyName} required /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Industry">
                  <Select name="industry" defaultValue={brand.industry ?? ""}>
                    <option value="">Not set</option>
                    {NICHES.map((n) => <option key={n}>{n}</option>)}
                  </Select>
                </Field>
                <Field label="City">
                  <Select name="city" defaultValue={brand.city ?? ""}>
                    <option value="">Not set</option>
                    {CITIES.map((c) => <option key={c}>{c}</option>)}
                  </Select>
                </Field>
              </div>
              <Field label="Website"><Input name="website" type="url" defaultValue={brand.website ?? ""} placeholder="https://" /></Field>
              <Field label="About your company" hint="Creators read this before accepting offers.">
                <Textarea name="about" rows={5} maxLength={1500} defaultValue={brand.about} />
              </Field>
            </ActionForm>
          </Card>
        )}
        {u.role === "creator" && (
          <Card title="Creator profile">
            <p className="text-sm text-ink-soft">
              Edit your niches, rates and portfolio on <Link href="/creator/profile" className="text-brand underline">your profile</Link>, and linked accounts under <Link href="/creator/accounts" className="text-brand underline">Social accounts</Link>.
            </p>
          </Card>
        )}
        <Card title="Your name">
          <ActionForm action={saveName} submitLabel="Save name">
            <Field label="Name"><Input name="name" defaultValue={u.name} required minLength={2} /></Field>
          </ActionForm>
        </Card>
        <Card title="Change password">
          <ActionForm action={savePassword} submitLabel="Change password">
            <Field label="Current password"><Input name="current" type="password" autoComplete="current-password" required /></Field>
            <Field label="New password" hint="At least 8 characters"><Input name="next" type="password" autoComplete="new-password" minLength={8} required /></Field>
            <Field label="Confirm new password"><Input name="confirm" type="password" autoComplete="new-password" minLength={8} required /></Field>
          </ActionForm>
          {u.role === "admin" && <p className="mt-3 text-xs text-ink-soft">Note: the admin password is reset from the ADMIN_PASSWORD setting on every deploy.</p>}
        </Card>
      </div>
    </Page>
  );
}
