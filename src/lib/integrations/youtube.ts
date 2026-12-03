/**
 * YouTube Data API v3 (free, API key only, no app review).
 * Set YOUTUBE_API_KEY to enable live stats and post verification for YouTube.
 * Default quota is 10,000 units/day; every call used here costs 1 unit.
 */
import type { LivePost } from "../domain/verification";

const API = "https://www.googleapis.com/youtube/v3";

export function youtubeEnabled(): boolean {
  return Boolean(process.env.YOUTUBE_API_KEY);
}

async function call<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new Error("YOUTUBE_API_KEY is not set");
  const qs = new URLSearchParams({ ...params, key });
  const res = await fetch(`${API}/${path}?${qs}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`YouTube API ${path} failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

type ChannelList = {
  items?: {
    id: string;
    snippet: { title: string; description: string; customUrl?: string; country?: string };
    statistics: { subscriberCount?: string; hiddenSubscriberCount?: boolean; videoCount?: string };
    contentDetails: { relatedPlaylists: { uploads: string } };
  }[];
};
type PlaylistItems = { items?: { contentDetails: { videoId: string } }[] };
type VideoList = {
  items?: {
    id: string;
    snippet: { title: string; description: string; publishedAt: string; channelId?: string };
    statistics: { viewCount?: string; likeCount?: string; commentCount?: string };
    status?: { privacyStatus: string };
  }[];
};
type CommentThreads = { items?: { snippet: { topLevelComment: { snippet: { textOriginal: string } } } }[] };

export type ChannelStats = {
  channelId: string;
  title: string;
  description: string;
  handle: string | null;
  country: string | null;
  followers: number;
  avgViews: number;
  avgLikes: number;
  avgComments: number;
  postsSampled: number;
  sampleComments: string[];
};

/** Accepts a channel ID (UC…), an @handle, or a channel URL. */
export function parseChannelRef(input: string): { id?: string; handle?: string } {
  const s = input.trim();
  const idMatch = s.match(/(UC[\w-]{22})/);
  if (idMatch) return { id: idMatch[1] };
  const handleMatch = s.match(/@([\w.-]{3,})/);
  if (handleMatch) return { handle: `@${handleMatch[1]}` };
  return { handle: s.startsWith("@") ? s : `@${s}` };
}

export async function fetchChannelStats(ref: string, sampleSize = 10): Promise<ChannelStats | null> {
  const r = parseChannelRef(ref);
  const ch = await call<ChannelList>("channels", {
    part: "snippet,statistics,contentDetails",
    ...(r.id ? { id: r.id } : { forHandle: r.handle! }),
  });
  const c = ch.items?.[0];
  if (!c) return null;

  const uploads = await call<PlaylistItems>("playlistItems", {
    part: "contentDetails",
    playlistId: c.contentDetails.relatedPlaylists.uploads,
    maxResults: String(sampleSize),
  });
  const ids = (uploads.items ?? []).map((i) => i.contentDetails.videoId);
  const videos = ids.length ? await call<VideoList>("videos", { part: "statistics", id: ids.join(",") }) : { items: [] };
  const vs = videos.items ?? [];
  const avg = (f: (v: (typeof vs)[number]) => string | undefined) =>
    vs.length ? Math.round(vs.reduce((s, v) => s + Number(f(v) ?? 0), 0) / vs.length) : 0;

  // Comments from the 3 most recent videos (comments may be disabled; ignore failures).
  const sampleComments: string[] = [];
  for (const id of ids.slice(0, 3)) {
    try {
      const ct = await call<CommentThreads>("commentThreads", { part: "snippet", videoId: id, maxResults: "30", order: "time" });
      for (const t of ct.items ?? []) sampleComments.push(t.snippet.topLevelComment.snippet.textOriginal);
    } catch {
      /* comments disabled */
    }
  }

  return {
    channelId: c.id,
    title: c.snippet.title,
    description: c.snippet.description,
    handle: c.snippet.customUrl ?? null,
    country: c.snippet.country ?? null,
    followers: Number(c.statistics.subscriberCount ?? 0),
    avgViews: avg((v) => v.statistics.viewCount),
    avgLikes: avg((v) => v.statistics.likeCount),
    avgComments: avg((v) => v.statistics.commentCount),
    postsSampled: vs.length,
    sampleComments,
  };
}

export async function fetchVideo(videoId: string): Promise<Omit<LivePost, "ownedByCreator"> & { channelId: string | null }> {
  const res = await call<VideoList>("videos", {
    part: "snippet,statistics,status",
    id: videoId,
  });
  const v = res.items?.[0];
  if (!v) return { exists: false, isPublic: false, title: "", description: "", publishedAt: null, views: null, channelId: null };
  return {
    exists: true,
    isPublic: v.status?.privacyStatus === "public",
    title: v.snippet.title,
    description: v.snippet.description,
    publishedAt: new Date(v.snippet.publishedAt),
    views: v.statistics.viewCount != null ? Number(v.statistics.viewCount) : null,
    channelId: v.snippet.channelId ?? null,
  };
}
