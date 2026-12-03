/** Small bar chart of amounts per month ("2026-11" keys). Single series, labelled values. */
export function MonthBars({ data, label }: { data: [string, number][]; label: string }) {
  if (data.length === 0) return null;
  const max = Math.max(...data.map(([, v]) => v), 1);
  const fmt = (k: string) => new Date(`${k}-01T00:00:00Z`).toLocaleDateString("en-PK", { month: "short", timeZone: "UTC" });
  return (
    <figure>
      <figcaption className="sr-only">{label}</figcaption>
      <div className="flex h-40 items-end gap-3" role="list">
        {data.map(([k, v]) => (
          <div key={k} className="flex flex-1 flex-col items-center gap-1" role="listitem" aria-label={`${fmt(k)}: PKR ${v.toLocaleString("en-PK")}`}>
            <span className="text-[11px] tabular-nums text-ink-soft">{v >= 1000 ? `${Math.round(v / 1000)}k` : v}</span>
            <div className="w-full max-w-12 rounded-t bg-brand" style={{ height: `${Math.max(4, (v / max) * 110)}px` }} />
            <span className="text-xs text-ink-soft">{fmt(k)}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}
