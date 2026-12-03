import { getDb } from "@/lib/db";
import { CITIES, NICHES, PLATFORMS } from "@/lib/services/creators";
import { searchCreators } from "@/lib/services/queries";
import { CreatorCard } from "@/components/creator-card";
import { Button, Empty, Input, PLATFORM_LABEL, Page, Select } from "@/components/ui";

export const metadata = { title: "Find creators" };

export default async function CreatorsPage({ searchParams }: PageProps<"/creators">) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const platform = PLATFORMS.find((p) => p === one("platform"));
  const type = one("type") === "ugc" ? "ugc" : "dedicated";
  const rows = await searchCreators(await getDb(), {
    q: one("q")?.slice(0, 60),
    niche: NICHES.find((n) => n === one("niche")),
    city: CITIES.find((c) => c === one("city")),
    platform,
    type,
    maxPrice: Number(one("maxPrice")) || undefined,
  });

  return (
    <Page title="Find creators" subtitle="Tip: create a campaign to get ranked recommendations with reasons.">
      <form className="mb-6 grid gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-3 lg:grid-cols-7">
        <Input name="q" placeholder="Search name or bio" defaultValue={one("q")} className="lg:col-span-2" />
        <Select name="niche" defaultValue={one("niche") ?? ""}>
          <option value="">Any niche</option>
          {NICHES.map((n) => <option key={n}>{n}</option>)}
        </Select>
        <Select name="city" defaultValue={one("city") ?? ""}>
          <option value="">Any city</option>
          {CITIES.map((c) => <option key={c}>{c}</option>)}
        </Select>
        <Select name="platform" defaultValue={platform ?? ""}>
          <option value="">Any platform</option>
          {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}
        </Select>
        <div className="flex gap-2">
          <Select name="type" defaultValue={type} aria-label="Price for">
            <option value="dedicated">Post</option>
            <option value="ugc">UGC</option>
          </Select>
          <Input name="maxPrice" type="number" placeholder="Max PKR" defaultValue={one("maxPrice")} />
        </div>
        <Button type="submit">Search</Button>
      </form>
      {rows.length === 0 ? (
        <Empty>No creators match these filters.</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((c) => <CreatorCard key={c.userId} c={c} />)}
        </div>
      )}
    </Page>
  );
}
