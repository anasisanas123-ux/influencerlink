/**
 * Automatic checks on a submitted deliverable (rule-based; no paid AI).
 *
 *  - pass: every check passed. Brand still reviews; auto-release applies.
 *  - warn: something could not be confirmed automatically, so the brand must look closely.
 *  - fail: a hard requirement is clearly missing. The creator is told before the brand
 *          sees it, and can fix and resubmit.
 *
 * Where the platform's API is available (YouTube), the live post itself is inspected.
 * Other platforms rely on the creator's checklist plus brand review.
 */
import type { Platform } from "./authenticity";

export type CheckItem = { code: string; status: "pass" | "warn" | "fail"; detail: string };

export type Requirements = {
  hashtags: string[];
  mentions: string[];
  mustShowProduct: boolean;
  minLiveDays: number;
};

/** What we could read about the live post from the platform API (if anything). */
export type LivePost = {
  exists: boolean;
  isPublic: boolean;
  title: string;
  description: string;
  publishedAt: Date | null;
  views: number | null;
  /** Whether the post belongs to the creator's linked account (null = unknown). */
  ownedByCreator: boolean | null;
};

export type SubmissionInput = {
  bookingType: "ugc" | "dedicated";
  platform: Platform;
  requirements: Requirements;
  url: string;
  declarations: Record<string, boolean>;
  bookingCreatedAt: Date;
  livePost: LivePost | null;
};

const PLATFORM_HOSTS: Record<Platform, string[]> = {
  instagram: ["instagram.com"],
  tiktok: ["tiktok.com"],
  youtube: ["youtube.com", "youtu.be"],
  facebook: ["facebook.com", "fb.watch"],
};

/** Disclosure tags accepted as "this is a paid promotion". */
export const DISCLOSURE_TAGS = ["#ad", "#sponsored", "#paidpartnership", "#collab", "#partner"];

export function parseUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

function hostMatches(u: URL, hosts: string[]): boolean {
  const h = u.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  return hosts.some((x) => h === x || h.endsWith(`.${x}`));
}

export function youtubeVideoId(raw: string): string | null {
  const u = parseUrl(raw);
  if (!u) return null;
  const host = u.hostname.replace(/^www\.|^m\./, "");
  if (host === "youtu.be") return u.pathname.slice(1).split("/")[0] || null;
  if (host.endsWith("youtube.com")) {
    if (u.searchParams.get("v")) return u.searchParams.get("v");
    const m = u.pathname.match(/^\/(shorts|embed|live)\/([\w-]{6,})/);
    if (m) return m[2];
  }
  return null;
}

export function checkSubmission(input: SubmissionInput): { status: "pass" | "warn" | "fail"; checks: CheckItem[] } {
  const checks: CheckItem[] = [];
  const url = parseUrl(input.url);
  const req = input.requirements;

  if (!url) {
    checks.push({ code: "link", status: "fail", detail: "The link is not a valid web address." });
    return { status: "fail", checks };
  }

  if (input.bookingType === "dedicated") {
    if (!hostMatches(url, PLATFORM_HOSTS[input.platform])) {
      checks.push({ code: "platform", status: "fail", detail: `The link is not a ${input.platform} post.` });
    } else {
      checks.push({ code: "platform", status: "pass", detail: `Link points to ${input.platform}.` });
    }

    const live = input.livePost;
    if (live) {
      if (!live.exists) checks.push({ code: "live", status: "fail", detail: "The post could not be found. It may be deleted or the link is wrong." });
      else if (!live.isPublic) checks.push({ code: "live", status: "fail", detail: "The post is not public." });
      else checks.push({ code: "live", status: "pass", detail: "Post is live and public." });

      if (live.exists && live.ownedByCreator === false) {
        checks.push({ code: "owner", status: "fail", detail: "This post is not on the creator's linked account." });
      }
      if (live.exists && live.publishedAt && live.publishedAt.getTime() < input.bookingCreatedAt.getTime()) {
        checks.push({ code: "fresh", status: "fail", detail: "This post was published before the booking was made. It must be new content." });
      }

      const text = `${live.title}\n${live.description}`.toLowerCase();
      if (live.exists) {
        const hasDisclosure = DISCLOSURE_TAGS.some((t) => text.includes(t));
        checks.push(
          hasDisclosure
            ? { code: "disclosure", status: "pass", detail: "Paid-promotion disclosure found." }
            : { code: "disclosure", status: "fail", detail: `No paid-promotion disclosure (${DISCLOSURE_TAGS.slice(0, 2).join(" / ")}) in the title or description.` },
        );
        const missingTags = req.hashtags.filter((t) => !text.includes(t.toLowerCase()));
        const missingMentions = req.mentions.filter((m) => !text.includes(m.toLowerCase()));
        if (missingTags.length || missingMentions.length) {
          checks.push({ code: "tags", status: "fail", detail: `Missing from the post: ${[...missingTags, ...missingMentions].join(", ")}.` });
        } else if (req.hashtags.length || req.mentions.length) {
          checks.push({ code: "tags", status: "pass", detail: "All required hashtags and mentions are present." });
        }
      }
    } else {
      checks.push({ code: "live", status: "warn", detail: `Automatic post checking isn't available for ${input.platform} yet. The brand should open the link and confirm.` });
      const declaredTags = input.declarations.tagsAndDisclosure === true;
      checks.push(
        declaredTags
          ? { code: "disclosure", status: "warn", detail: "Creator confirms the required hashtags, mentions and #ad disclosure are included (not machine-verified)." }
          : { code: "disclosure", status: "fail", detail: "Creator has not confirmed the hashtags, mentions and #ad disclosure." },
      );
    }

    if (req.minLiveDays > 0) {
      checks.push({ code: "stay_live", status: "warn", detail: `Post must stay up for ${req.minLiveDays} days. It will be re-checked before final payment where possible.` });
    }
  } else {
    // UGC: content files delivered to the brand (Drive/Dropbox/WeTransfer link etc.)
    checks.push({ code: "link", status: "pass", detail: "Content link provided." });
    if (input.declarations.rawFilesIncluded !== true) {
      checks.push({ code: "files", status: "warn", detail: "Creator did not confirm the full-quality files are included." });
    }
  }

  if (req.mustShowProduct) {
    checks.push(
      input.declarations.productShown === true
        ? { code: "product", status: "warn", detail: "Creator confirms the product is clearly shown (brand to confirm)." }
        : { code: "product", status: "fail", detail: "The brief requires the product to be shown, and the creator has not confirmed it is." },
    );
  }

  const status = checks.some((c) => c.status === "fail") ? "fail" : checks.some((c) => c.status === "warn") ? "warn" : "pass";
  return { status, checks };
}
