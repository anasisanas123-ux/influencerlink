import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  real,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

// ---------- enums ----------
export const roleEnum = pgEnum("role", ["brand", "creator", "admin"]);
export const platformEnum = pgEnum("platform", ["instagram", "tiktok", "youtube", "facebook"]);
export const dataSourceEnum = pgEnum("data_source", ["api", "self_reported", "demo"]);
export const bookingTypeEnum = pgEnum("booking_type", ["ugc", "dedicated"]);
export const pricingModelEnum = pgEnum("pricing_model", ["flat", "base_plus_bonus"]);
export const bookingStatusEnum = pgEnum("booking_status", [
  "proposed", // brand sent offer, waiting for creator
  "awaiting_payment", // creator accepted + signed, brand must fund escrow
  "in_progress", // escrow funded, work underway
  "completed", // every milestone settled
  "cancelled", // cancelled before funding
  "declined", // creator declined
]);
export const milestoneKindEnum = pgEnum("milestone_kind", ["work", "bonus"]);
export const milestoneStatusEnum = pgEnum("milestone_status", [
  "pending", // waiting for creator to submit
  "submitted", // waiting for brand review (auto-release clock running)
  "revision_requested",
  "disputed",
  "released", // money paid to creator (minus commission)
  "refunded", // money returned to brand
  "settled", // bonus milestone: split between creator and brand
]);
export const checkStatusEnum = pgEnum("check_status", ["pass", "warn", "fail"]);
export const paymentStatusEnum = pgEnum("payment_status", ["initiated", "succeeded", "failed"]);
export const ledgerTypeEnum = pgEnum("ledger_type", [
  "escrow_in", // brand funded escrow
  "release_creator", // creator's share released
  "commission", // platform's 15%
  "refund_brand", // returned to brand
]);
export const disputeStatusEnum = pgEnum("dispute_status", ["open", "resolved"]);
export const reviewStatusEnum = pgEnum("flag_review_status", ["pending", "cleared", "confirmed"]);
export const payoutStatusEnum = pgEnum("payout_status", ["requested", "paid", "rejected"]);

// ---------- users & profiles ----------
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  /** Optional short login name (used for the admin account). Lower-case. */
  username: text("username").unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  role: roleEnum("role").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const brandProfiles = pgTable("brand_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  companyName: text("company_name").notNull(),
  industry: text("industry"),
  city: text("city"),
  website: text("website"),
  about: text("about").notNull().default(""),
  premiumUntil: timestamp("premium_until", { withTimezone: true }),
});

export const creatorProfiles = pgTable("creator_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  displayName: text("display_name").notNull(),
  bio: text("bio").notNull().default(""),
  city: text("city").notNull().default(""),
  /** First niche is the creator's primary niche. */
  niches: text("niches").array().notNull().default([]),
  languages: text("languages").array().notNull().default([]),
  /** Price for one dedicated post on the creator's own account (PKR). */
  dedicatedRatePkr: integer("dedicated_rate_pkr").notNull().default(0),
  /** Price for one UGC video delivered to the brand (PKR). */
  ugcRatePkr: integer("ugc_rate_pkr").notNull().default(0),
  portfolioUrls: text("portfolio_urls").array().notNull().default([]),
  authenticityScore: integer("authenticity_score"),
  authenticityConfidence: text("authenticity_confidence"),
  authenticityCheckedAt: timestamp("authenticity_checked_at", { withTimezone: true }),
  featuredUntil: timestamp("featured_until", { withTimezone: true }),
  premiumUntil: timestamp("premium_until", { withTimezone: true }),
});

export const socialAccounts = pgTable(
  "social_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creatorId: uuid("creator_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    platform: platformEnum("platform").notNull(),
    handle: text("handle").notNull(),
    externalId: text("external_id"),
    url: text("url"),
    dataSource: dataSourceEnum("data_source").notNull(),
    /** Ownership confirmed (API link, or admin checked a verification code in bio). */
    ownershipVerified: boolean("ownership_verified").notNull().default(false),
    verificationCode: text("verification_code"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("social_creator_platform").on(t.creatorId, t.platform)],
);

export const metricSnapshots = pgTable(
  "metric_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    socialAccountId: uuid("social_account_id")
      .notNull()
      .references(() => socialAccounts.id, { onDelete: "cascade" }),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
    followers: integer("followers").notNull(),
    avgViews: integer("avg_views"),
    avgLikes: integer("avg_likes"),
    avgComments: integer("avg_comments"),
    postsSampled: integer("posts_sampled"),
    /** Share of audience located in Pakistan, 0-100, when known. */
    audiencePkPct: real("audience_pk_pct"),
    sampleComments: jsonb("sample_comments").$type<string[]>().notNull().default([]),
    /** Link to the creator's insights screenshot (self-reported data). */
    evidenceUrl: text("evidence_url"),
    source: dataSourceEnum("source").notNull(),
  },
  (t) => [index("snap_account_time").on(t.socialAccountId, t.capturedAt)],
);

export type AuthenticityFlag = {
  code: string;
  severity: "low" | "medium" | "high";
  platform?: string;
  detail: string;
};

export const authenticityReports = pgTable("authenticity_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  creatorId: uuid("creator_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  confidence: text("confidence").notNull(),
  flags: jsonb("flags").$type<AuthenticityFlag[]>().notNull().default([]),
  reviewStatus: reviewStatusEnum("review_status").notNull().default("pending"),
  reviewNote: text("review_note"),
  reviewedBy: uuid("reviewed_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- campaigns & bookings ----------
export const campaigns = pgTable("campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  brandId: uuid("brand_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  niche: text("niche").notNull(),
  type: bookingTypeEnum("type").notNull(),
  platform: platformEnum("platform"),
  /** null = nationwide */
  city: text("city"),
  budgetPkr: integer("budget_pkr").notNull(),
  brief: text("brief").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type BookingRequirements = {
  hashtags: string[]; // e.g. ["#ad", "#brandname"]
  mentions: string[]; // e.g. ["@brand"]
  mustShowProduct: boolean;
  minLiveDays: number; // dedicated posts must stay up this long
};

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    brandId: uuid("brand_id").notNull().references(() => users.id),
    creatorId: uuid("creator_id").notNull().references(() => users.id),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    type: bookingTypeEnum("type").notNull(),
    platform: platformEnum("platform").notNull(),
    niche: text("niche"),
    brief: text("brief").notNull(),
    requirements: jsonb("requirements").$type<BookingRequirements>().notNull(),
    pricingModel: pricingModelEnum("pricing_model").notNull().default("flat"),
    /** Bonus per 1,000 views on the post (base_plus_bonus only), up to bonusCapPkr. */
    bonusPer1kViewsPkr: integer("bonus_per_1k_views_pkr").notNull().default(0),
    bonusCapPkr: integer("bonus_cap_pkr").notNull().default(0),
    /** Days after posting at which views are measured for the bonus. */
    bonusMeasureAfterDays: integer("bonus_measure_after_days").notNull().default(7),
    usageRights: boolean("usage_rights").notNull().default(false),
    usageRightsFeePkr: integer("usage_rights_fee_pkr").notNull().default(0),
    /** Brand has this many days to review a submission before it auto-releases. */
    autoReleaseDays: integer("auto_release_days").notNull().default(5),
    status: bookingStatusEnum("status").notNull().default("proposed"),
    contractText: text("contract_text"),
    brandSignedAt: timestamp("brand_signed_at", { withTimezone: true }),
    creatorSignedAt: timestamp("creator_signed_at", { withTimezone: true }),
    fundedAt: timestamp("funded_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("booking_brand").on(t.brandId), index("booking_creator").on(t.creatorId)],
);

export const milestones = pgTable(
  "milestones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    kind: milestoneKindEnum("kind").notNull().default("work"),
    title: text("title").notNull(),
    amountPkr: integer("amount_pkr").notNull(),
    status: milestoneStatusEnum("status").notNull().default("pending"),
    dueDate: timestamp("due_date", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    reviewDeadline: timestamp("review_deadline", { withTimezone: true }),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    /** Bonus milestone: views measured and the amount actually earned. */
    measuredViews: integer("measured_views"),
    earnedPkr: integer("earned_pkr"),
  },
  (t) => [uniqueIndex("milestone_booking_seq").on(t.bookingId, t.seq)],
);

export type CheckItem = { code: string; status: "pass" | "warn" | "fail"; detail: string };

export const submissions = pgTable("submissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  milestoneId: uuid("milestone_id").notNull().references(() => milestones.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  notes: text("notes").notNull().default(""),
  /** Creator's self-declared checklist (product shown, disclosure added, ...). */
  declarations: jsonb("declarations").$type<Record<string, boolean>>().notNull().default({}),
  checkStatus: checkStatusEnum("check_status").notNull(),
  checks: jsonb("checks").$type<CheckItem[]>().notNull().default([]),
  /** Brand feedback when requesting a revision. */
  feedback: text("feedback"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id),
  provider: text("provider").notNull(), // "jazzcash" | "simulated"
  providerRef: text("provider_ref").notNull().unique(),
  amountPkr: integer("amount_pkr").notNull(),
  status: paymentStatusEnum("status").notNull().default("initiated"),
  responseCode: text("response_code"),
  responseMessage: text("response_message"),
  raw: jsonb("raw").$type<Record<string, string>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

/** Append-only money ledger. Escrow held for a booking = escrow_in - everything else. */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id").notNull().references(() => bookings.id),
    milestoneId: uuid("milestone_id").references(() => milestones.id),
    type: ledgerTypeEnum("type").notNull(),
    amountPkr: integer("amount_pkr").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ledger_booking").on(t.bookingId)],
);

export const disputes = pgTable("disputes", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id),
  milestoneId: uuid("milestone_id").notNull().references(() => milestones.id),
  openedBy: uuid("opened_by").notNull().references(() => users.id),
  reason: text("reason").notNull(),
  status: disputeStatusEnum("status").notNull().default("open"),
  /** Percentage of the milestone paid to the creator on resolution (0-100). */
  creatorPct: integer("creator_pct"),
  resolutionNote: text("resolution_note"),
  resolvedBy: uuid("resolved_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id").references(() => users.id), // null = system message
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("message_booking").on(t.bookingId, t.createdAt)],
);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id").notNull().references(() => bookings.id),
    fromUserId: uuid("from_user_id").notNull().references(() => users.id),
    toUserId: uuid("to_user_id").notNull().references(() => users.id),
    rating: integer("rating").notNull(),
    comment: text("comment").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("review_once").on(t.bookingId, t.fromUserId)],
);

export const payouts = pgTable("payouts", {
  id: uuid("id").primaryKey().defaultRandom(),
  creatorId: uuid("creator_id").notNull().references(() => users.id),
  amountPkr: integer("amount_pkr").notNull(),
  method: text("method").notNull(), // e.g. "JazzCash 03xx-xxxxxxx"
  status: payoutStatusEnum("status").notNull().default("requested"),
  reference: text("reference"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
});


// ---------- paid extras (featured listing, premium plans) ----------
export const productEnum = pgEnum("product", ["featured_listing", "creator_premium", "brand_premium"]);

/** Platform revenue that is NOT escrow: paid straight to InfluenceLink. */
export const purchases = pgTable(
  "purchases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    product: productEnum("product").notNull(),
    amountPkr: integer("amount_pkr").notNull(),
    provider: text("provider").notNull(), // "jazzcash" | "simulated"
    providerRef: text("provider_ref").notNull().unique(),
    status: paymentStatusEnum("status").notNull().default("initiated"),
    /** Filled when the payment succeeds: the period this purchase covers. */
    periodStart: timestamp("period_start", { withTimezone: true }),
    periodEnd: timestamp("period_end", { withTimezone: true }),
    responseCode: text("response_code"),
    raw: jsonb("raw").$type<Record<string, string>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [index("purchase_user").on(t.userId)],
);

// ---------- contact form ----------
export const contactMessages = pgTable("contact_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  topic: text("topic").notNull(),
  message: text("message").notNull(),
  handled: boolean("handled").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
