import { boolean, index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { Channel, Decision, FindingSource, FindingStatus, Product, Risk, Severity, Status, Team } from "@/lib/domain";
import type { RuleId } from "@/lib/rules/catalog";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const submissions = pgTable(
  "submissions",
  {
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    product: text("product").$type<Product>().notNull(),
    channel: text("channel").$type<Channel>().notNull(),
    partner: text("partner"),
    submittedBy: text("submitted_by").notNull(),
    submitterPersona: text("submitter_persona"), // "sam" for the demo marketer
    status: text("status").$type<Status>().notNull(),
    decision: text("decision").$type<Decision>(),
    risk: text("risk").$type<Risk>().notNull(),
    rounds: integer("rounds").notNull().default(1), // versions written by marketing
    currentVersion: integer("current_version").notNull().default(1),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    demoHistory: boolean("demo_history").notNull().default(false), // seeded history for the metrics page
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("submissions_status_idx").on(t.status)],
);

// Versions are never edited. A decision always points at the exact text approved.
export const versions = pgTable(
  "versions",
  {
    id: serial("id").primaryKey(),
    submissionId: integer("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    body: text("body").notNull(),
    authorName: text("author_name").notNull(),
    authorTeam: text("author_team").$type<Team>().notNull(),
    note: text("note"),
    aiStatus: text("ai_status").notNull(), // ok | unavailable | refused | limited | skipped
    aiNote: text("ai_note"),
    createdAt: createdAt(),
  },
  // One row per version number: a retried write fails instead of duplicating.
  (t) => [uniqueIndex("versions_submission_number_idx").on(t.submissionId, t.number)],
);

export const findings = pgTable(
  "findings",
  {
    id: serial("id").primaryKey(),
    submissionId: integer("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    versionId: integer("version_id")
      .notNull()
      .references(() => versions.id, { onDelete: "cascade" }),
    ruleId: text("rule_id").$type<RuleId>().notNull(),
    source: text("source").$type<FindingSource>().notNull(),
    severity: text("severity").$type<Severity>().notNull(),
    quote: text("quote"),
    spanStart: integer("span_start"),
    spanEnd: integer("span_end"),
    explanation: text("explanation").notNull(),
    fixKind: text("fix_kind").$type<"replace" | "append">(),
    fixText: text("fix_text"),
    status: text("status").$type<FindingStatus>().notNull(),
    dismissReason: text("dismiss_reason"),
    dismissNote: text("dismiss_note"),
    resolvedBy: text("resolved_by"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    carriedFromId: integer("carried_from_id"),
    stillPresent: boolean("still_present").notNull().default(false),
    model: text("model"),
    promptVersion: text("prompt_version"),
    createdAt: createdAt(),
  },
  (t) => [index("findings_version_idx").on(t.versionId), index("findings_submission_idx").on(t.submissionId)],
);

// The audit log. Only ever added to.
export const events = pgTable(
  "events",
  {
    id: serial("id").primaryKey(),
    submissionId: integer("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number"),
    actorName: text("actor_name").notNull(),
    actorTeam: text("actor_team").notNull(), // compliance | marketing | system | legal
    type: text("type").notNull(),
    message: text("message").notNull(),
    data: jsonb("data"),
    createdAt: createdAt(),
  },
  (t) => [index("events_submission_idx").on(t.submissionId), index("events_created_idx").on(t.createdAt)],
);

// AI results by content hash: a pre-check followed by submitting the same text costs
// one call, and counting rows per hour gives a simple spend limit.
export const analysisCache = pgTable("analysis_cache", {
  key: text("key").primaryKey(),
  result: jsonb("result").notNull(),
  createdAt: createdAt(),
});

// One row per AI call attempt, for the hourly spend cap.
export const aiCalls = pgTable("ai_calls", {
  id: serial("id").primaryKey(),
  createdAt: createdAt(),
});

export type SubmissionRow = typeof submissions.$inferSelect;
export type VersionRow = typeof versions.$inferSelect;
export type FindingRow = typeof findings.$inferSelect;
export type EventRow = typeof events.$inferSelect;
