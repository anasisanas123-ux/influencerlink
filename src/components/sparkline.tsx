/** Tiny follower-history line. A sudden vertical jump is what bought followers look like. */
export function FollowerSparkline({ points }: { points: { capturedAt: Date; followers: number }[] }) {
  if (points.length < 2) return null;
  const w = 120;
  const h = 32;
  const ys = points.map((p) => p.followers);
  const min = Math.min(...ys);
  const max = Math.max(...ys);
  const span = max - min || 1;
  const d = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${((i / (points.length - 1)) * w).toFixed(1)},${(h - 2 - ((p.followers - min) / span) * (h - 4)).toFixed(1)}`)
    .join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Followers over ${points.length} weeks, from ${min.toLocaleString()} to ${max.toLocaleString()}`}>
      <title>Follower history</title>
      <path d={d} fill="none" stroke="var(--color-brand)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
