/** Plain-language collaboration agreement generated from the booking terms. */
import { COMMISSION_RATE, formatPkr } from "./money";
import type { MilestoneDraft } from "./escrow";

export type ContractInput = {
  brandName: string;
  creatorName: string;
  title: string;
  type: "ugc" | "dedicated";
  platform: string;
  brief: string;
  hashtags: string[];
  mentions: string[];
  mustShowProduct: boolean;
  minLiveDays: number;
  pricingModel: "flat" | "base_plus_bonus";
  bonusPer1kViewsPkr: number;
  bonusCapPkr: number;
  bonusMeasureAfterDays: number;
  usageRights: boolean;
  usageRightsFeePkr: number;
  autoReleaseDays: number;
  milestones: (MilestoneDraft & { dueDate: Date | null })[];
};

export function generateContract(c: ContractInput): string {
  const pct = Math.round(COMMISSION_RATE * 100);
  const lines: string[] = [];
  lines.push(`COLLABORATION AGREEMENT: ${c.title}`);
  lines.push("");
  lines.push(`Brand: ${c.brandName}`);
  lines.push(`Creator: ${c.creatorName}`);
  lines.push(`Platform: InfluenceLink (intermediary; not a party to the creative work)`);
  lines.push("");
  lines.push("1. Work");
  lines.push(
    c.type === "ugc"
      ? `The Creator will produce content for the Brand to publish on its own channels (UGC). The Creator does not post it on their own ${c.platform} account unless agreed in writing.`
      : `The Creator will publish dedicated promotional content on their own ${c.platform} account.`,
  );
  lines.push(`Brief: ${c.brief}`);
  if (c.hashtags.length || c.mentions.length) lines.push(`Must include: ${[...c.hashtags, ...c.mentions].join(" ")}`);
  if (c.mustShowProduct) lines.push("The product must be clearly shown.");
  if (c.type === "dedicated") {
    lines.push("The post must be clearly disclosed as a paid promotion (e.g. #ad or the platform's paid-partnership label).");
    if (c.minLiveDays > 0) lines.push(`The post must remain public for at least ${c.minLiveDays} days.`);
  }
  lines.push("");
  lines.push("2. Payment and escrow");
  lines.push("The Brand pays the full amount below into escrow before work starts. Each milestone is paid to the Creator only when it is approved.");
  for (const [i, m] of c.milestones.entries()) {
    lines.push(`  ${i + 1}. ${m.title}: ${formatPkr(m.amountPkr)}${m.dueDate ? `, due ${m.dueDate.toISOString().slice(0, 10)}` : ""}`);
  }
  if (c.pricingModel === "base_plus_bonus") {
    lines.push(
      `Performance bonus: ${formatPkr(c.bonusPer1kViewsPkr)} per 1,000 views measured ${c.bonusMeasureAfterDays} days after posting, up to ${formatPkr(c.bonusCapPkr)}. Any unearned part of the bonus is refunded to the Brand.`,
    );
  }
  lines.push(`InfluenceLink keeps a ${pct}% commission from each amount paid to the Creator.`);
  lines.push(
    `After the Creator submits a milestone, the Brand has ${c.autoReleaseDays} days to approve it, request changes, or open a dispute. If the Brand does nothing, the milestone is approved automatically.`,
  );
  lines.push("");
  lines.push("3. Disputes");
  lines.push("Either party may open a dispute. The InfluenceLink team reviews the brief, the delivered work and the messages, and may release, refund, or split the milestone amount. Its decision on the escrowed funds is final.");
  lines.push("");
  lines.push("4. Content rights");
  lines.push(
    c.usageRights
      ? `For an additional ${formatPkr(c.usageRightsFeePkr)}, the Brand may use the delivered content in its own organic posts and paid ads for 12 months.`
      : "The Creator keeps ownership of the content. The Brand may share or repost the content with credit, but may not use it in paid ads without a separate agreement.",
  );
  lines.push("");
  lines.push("5. Conduct");
  lines.push("Neither party may use fake engagement, make misleading claims about the product, or take payment for this booking outside InfluenceLink.");
  return lines.join("\n");
}
