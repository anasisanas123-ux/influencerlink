import { eq } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { CITIES, NICHES } from "@/lib/services/creators";
import { creatorIsPremium } from "@/lib/services/purchases";
import { LIMITS } from "@/lib/domain/products";
import { ActionForm } from "@/components/action-form";
import { Card, Checkbox, Field, Input, Notice, Page, Select, Textarea } from "@/components/ui";
import { saveProfile } from "../actions";

export const metadata = { title: "Your profile" };

export default async function ProfilePage({ searchParams }: PageProps<"/creator/profile">) {
  const u = await requireUser("creator");
  const { welcome } = await searchParams;
  const db = await getDb();
  const [p] = await db.select().from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, u.id));
  const premium = await creatorIsPremium(db, u.id);
  return (
    <Page title="Your creator profile" subtitle="This is what brands see when they search.">
      {welcome && (
        <div className="mb-6">
          <Notice tone="good">Welcome! Fill in your niches and rates, then link your social accounts so brands can find you.</Notice>
        </div>
      )}
      <Card>
        <ActionForm action={saveProfile} submitLabel="Save profile">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Display name">
              <Input name="displayName" defaultValue={p.displayName} required />
            </Field>
            <Field label="City">
              <Select name="city" defaultValue={p.city}>
                {CITIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Bio">
            <Textarea name="bio" defaultValue={p.bio} maxLength={1000} />
          </Field>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Niches (up to 4; tick your main one first)</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {NICHES.map((n) => (
                <Checkbox key={n} name="niches" value={n} defaultChecked={p.niches.includes(n)} label={n} />
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Dedicated post rate (PKR)" hint="One post on your own account">
              <Input name="dedicatedRatePkr" type="number" min={0} defaultValue={p.dedicatedRatePkr} />
            </Field>
            <Field label="UGC video rate (PKR)" hint="One video delivered to the brand">
              <Input name="ugcRatePkr" type="number" min={0} defaultValue={p.ugcRatePkr} />
            </Field>
            <Field label="Languages" hint="Comma separated">
              <Input name="languages" defaultValue={p.languages.join(", ")} placeholder="Urdu, English" />
            </Field>
          </div>
          <Field label="Portfolio links" hint={`One per line, up to ${premium ? LIMITS.premium.portfolioLinks : LIMITS.free.portfolioLinks}: your best past collaborations`}>
            <Textarea name="portfolioUrls" defaultValue={p.portfolioUrls.join("\n")} rows={3} />
          </Field>
          <p className="text-xs text-ink-soft">You receive 85% of each booking; InfluenceLink keeps 15%.</p>
        </ActionForm>
      </Card>
    </Page>
  );
}
