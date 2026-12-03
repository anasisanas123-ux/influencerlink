import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { campaignAllowance } from "@/lib/services/purchases";
import { CITIES, NICHES, PLATFORMS } from "@/lib/services/creators";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, Notice, PLATFORM_LABEL, Page, Select, Textarea } from "@/components/ui";
import { newCampaign } from "../../actions";

export const metadata = { title: "New campaign" };

export default async function NewCampaign() {
  const u = await requireUser("brand");
  const allowance = await campaignAllowance(await getDb(), u.id);
  return (
    <Page title="New campaign" subtitle="Describe what you need and we'll recommend the creators who fit it best.">
      {!allowance.premium && (
        <div className="mb-4 max-w-2xl">
          <Notice tone={allowance.canCreate ? "none" : "warn"}>
            Free plan: {allowance.used} of {allowance.limit} campaigns used. <Link href="/upgrade" className="font-medium underline">Brand Premium</Link> gives unlimited campaigns.
          </Notice>
        </div>
      )}
      <Card className="max-w-2xl">
        <ActionForm action={newCampaign} submitLabel="Get recommendations">
          <Field label="Campaign name">
            <Input name="title" placeholder="Summer sunscreen launch" required />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Niche">
              <Select name="niche">{NICHES.map((n) => <option key={n}>{n}</option>)}</Select>
            </Field>
            <Field label="What you need">
              <Select name="type">
                <option value="dedicated">Dedicated post on the creator&apos;s account</option>
                <option value="ugc">UGC: content for us to post</option>
              </Select>
            </Field>
            <Field label="Platform">
              <Select name="platform">
                <option value="">Any</option>
                {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}
              </Select>
            </Field>
            <Field label="Target city">
              <Select name="city">
                <option value="">Nationwide</option>
                {CITIES.map((c) => <option key={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Budget per creator (PKR)">
              <Input name="budgetPkr" type="number" min={500} required />
            </Field>
          </div>
          <Field label="Brief (optional)">
            <Textarea name="brief" />
          </Field>
        </ActionForm>
      </Card>
    </Page>
  );
}
