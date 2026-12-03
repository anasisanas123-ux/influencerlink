"use client";

import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { planMilestones } from "@/lib/domain/escrow";
import { splitRelease } from "@/lib/domain/money";
import { createBookingAction } from "../actions";

type Props = {
  creatorId: string;
  creatorName: string;
  campaignId?: string;
  platforms: string[];
  niches: string[];
  defaultNiche?: string;
  defaultType: "ugc" | "dedicated";
  dedicatedRatePkr: number;
  ugcRatePkr: number;
  defaultDeliverBy: string;
  defaultTitle?: string;
  defaultBrief?: string;
};

const LABEL: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook" };

export function BookingForm(p: Props) {
  const [type, setType] = useState<"ugc" | "dedicated">(p.defaultType);
  const [pricing, setPricing] = useState<"flat" | "base_plus_bonus">("flat");
  const [base, setBase] = useState(p.defaultType === "ugc" ? p.ugcRatePkr : p.dedicatedRatePkr);
  const [cap, setCap] = useState(0);
  const [usage, setUsage] = useState(false);
  const [usageFee, setUsageFee] = useState(0);

  let plan: { title: string; amountPkr: number }[] = [];
  let planError = "";
  try {
    plan = planMilestones({ type, pricingModel: type === "ugc" ? "flat" : pricing, basePkr: base, bonusCapPkr: cap, usageRightsFeePkr: usage ? usageFee : 0 });
  } catch (e) {
    planError = (e as Error).message;
  }
  const total = plan.reduce((s, m) => s + m.amountPkr, 0);
  const creatorGets = splitRelease(Math.max(0, total - (pricing === "base_plus_bonus" && type === "dedicated" ? cap : 0))).creator;

  return (
    <ActionForm action={createBookingAction} submitLabel="Send offer & sign">
      <input type="hidden" name="creatorId" value={p.creatorId} />
      {p.campaignId && <input type="hidden" name="campaignId" value={p.campaignId} />}
      <Field label="Title">
        <Input name="title" defaultValue={p.defaultTitle} placeholder="Winter lip balm launch" required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Type of work">
          <Select
            name="type"
            value={type}
            onChange={(e) => {
              const t = e.target.value as "ugc" | "dedicated";
              setType(t);
              setBase(t === "ugc" ? p.ugcRatePkr : p.dedicatedRatePkr);
            }}
          >
            <option value="dedicated">Dedicated post on their account</option>
            <option value="ugc">UGC: content for you to post</option>
          </Select>
        </Field>
        <Field label="Platform">
          <Select name="platform" defaultValue={p.platforms[0]}>
            {(type === "dedicated" ? p.platforms : Object.keys(LABEL)).map((x) => (
              <option key={x} value={x}>{LABEL[x]}</option>
            ))}
          </Select>
        </Field>
        <Field label="Niche">
          <Select name="niche" defaultValue={p.defaultNiche ?? p.niches[0]}>
            {p.niches.map((n) => <option key={n}>{n}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Brief" hint="What should the content say and show? Any do's and don'ts?">
        <Textarea name="brief" defaultValue={p.defaultBrief} minLength={20} required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Required hashtags" hint="#ad is always required for dedicated posts">
          <Input name="hashtags" placeholder="#ad #yourbrand" defaultValue={type === "dedicated" ? "#ad" : ""} />
        </Field>
        <Field label="Required mentions">
          <Input name="mentions" placeholder="@yourbrand" />
        </Field>
      </div>
      <Checkbox name="mustShowProduct" defaultChecked label="The product must be clearly shown" />

      <fieldset className="space-y-4 rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Payment</legend>
        {type === "dedicated" && (
          <Field label="Pricing">
            <Select name="pricingModel" value={pricing} onChange={(e) => setPricing(e.target.value as "flat")}>
              <option value="flat">Flat fee</option>
              <option value="base_plus_bonus">Base fee + bonus per 1,000 views</option>
            </Select>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={pricing === "base_plus_bonus" && type === "dedicated" ? "Base fee (PKR)" : "Price (PKR)"} hint={`${p.creatorName}'s rate: PKR ${(type === "ugc" ? p.ugcRatePkr : p.dedicatedRatePkr).toLocaleString()}`}>
            <Input name="basePkr" type="number" min={500} value={base || ""} onChange={(e) => setBase(Number(e.target.value))} required />
          </Field>
          {pricing === "base_plus_bonus" && type === "dedicated" && (
            <>
              <Field label="Bonus per 1,000 views">
                <Input name="bonusPer1kViewsPkr" type="number" min={1} defaultValue={100} required />
              </Field>
              <Field label="Bonus cap (PKR)" hint="Held in escrow; unused part is refunded">
                <Input name="bonusCapPkr" type="number" min={1} value={cap || ""} onChange={(e) => setCap(Number(e.target.value))} required />
              </Field>
              <Field label="Measure views after (days)">
                <Input name="bonusMeasureAfterDays" type="number" min={1} max={60} defaultValue={7} />
              </Field>
            </>
          )}
        </div>
        <Checkbox name="usageRights" checked={usage} onChange={(e) => setUsage(e.target.checked)} label="Buy usage rights (use the content in your own posts and ads for 12 months)" />
        {usage && (
          <Field label="Usage rights fee (PKR)">
            <Input name="usageRightsFeePkr" type="number" min={1} value={usageFee || ""} onChange={(e) => setUsageFee(Number(e.target.value))} required />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Final delivery date">
            <Input name="deliverBy" type="date" defaultValue={p.defaultDeliverBy} required />
          </Field>
          {type === "dedicated" && (
            <Field label="Post must stay up (days)">
              <Input name="minLiveDays" type="number" min={0} max={365} defaultValue={30} />
            </Field>
          )}
          <Field label="Your review window (days)" hint="Auto-approves if you don't respond">
            <Input name="autoReleaseDays" type="number" min={3} max={14} defaultValue={5} />
          </Field>
        </div>

        <div className="rounded-lg bg-canvas p-3 text-sm">
          {planError ? (
            <span className="text-red-700">{planError}</span>
          ) : (
            <>
              <div className="font-medium">You pay PKR {total.toLocaleString()} into escrow, released in {plan.length} step{plan.length === 1 ? "" : "s"}:</div>
              <ol className="mt-1 list-inside list-decimal text-ink-soft">
                {plan.map((m) => <li key={m.title}>{m.title}: PKR {m.amountPkr.toLocaleString()}</li>)}
              </ol>
              <div className="mt-1 text-xs text-ink-soft">The creator receives 85% of each payment ({`PKR ${creatorGets.toLocaleString()}`} of the guaranteed part); InfluenceLink keeps 15%.</div>
            </>
          )}
        </div>
      </fieldset>
      <p className="text-xs text-ink-soft">Sending the offer signs the generated agreement on your side. The creator signs when they accept.</p>
    </ActionForm>
  );
}
