import { sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// Single-user today, but every row is keyed so multi-user is a migration, not a rewrite.

export const profiles = sqliteTable("profiles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull(),
  location: text("location"),
  graduation: text("graduation"),
  workAuthorization: text("work_authorization"),
  // { futureNeeded, applyIfUnclear, rejectExplicitNo }
  sponsorship: text("sponsorship", { mode: "json" })
    .$type<SponsorshipPrefs>()
    .notNull()
    .default(sql`'{"futureNeeded":true,"applyIfUnclear":true,"rejectExplicitNo":true}'`),
  targetRoles: text("target_roles", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  avoidRoles: text("avoid_roles", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  preferredLocations: text("preferred_locations", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  experienceYears: real("experience_years"),
  salaryTarget: text("salary_target"),
  narrative: text("narrative"),
  dealBreakers: text("deal_breakers", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const resumes = sqliteTable("resumes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull().references(() => profiles.id),
  title: text("title").notNull().default("Primary resume"),
  contentMd: text("content_md").notNull(),
  isPrimary: integer("is_primary", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const jobSources = sqliteTable(
  "job_sources",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    type: text("type", { enum: ["greenhouse", "lever", "ashby"] }).notNull(),
    company: text("company").notNull(),
    url: text("url").notNull(),
    status: text("status", { enum: ["active", "error", "disabled"] }).notNull().default("active"),
    lastScannedAt: integer("last_scanned_at", { mode: "timestamp_ms" }),
    lastError: text("last_error"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  },
  (t) => [uniqueIndex("job_sources_url_unique").on(t.url)],
);

export const jobs = sqliteTable(
  "jobs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sourceId: integer("source_id").references(() => jobSources.id),
    externalId: text("external_id"),
    company: text("company").notNull(),
    title: text("title").notNull(),
    location: text("location"),
    url: text("url").notNull(),
    descriptionMd: text("description_md"),
    // active = seen in latest scan / verified; closed = gone from board; manual = pasted by user
    status: text("status", { enum: ["active", "closed", "unverified"] }).notNull().default("unverified"),
    postedAt: integer("posted_at", { mode: "timestamp_ms" }),
    firstSeenAt: integer("first_seen_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  },
  (t) => [
    uniqueIndex("jobs_url_unique").on(t.url),
    index("jobs_company_idx").on(t.company),
    index("jobs_status_idx").on(t.status),
  ],
);

export const fitReports = sqliteTable(
  "fit_reports",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    jobId: integer("job_id").notNull().references(() => jobs.id),
    profileId: integer("profile_id").notNull().references(() => profiles.id),
    resumeId: integer("resume_id").references(() => resumes.id),
    // prefilter = deterministic only; deep = LLM evaluation done
    stage: text("stage", { enum: ["prefilter", "deep"] }).notNull(),
    decision: text("decision", { enum: ["apply", "maybe", "skip"] }).notNull(),
    overallScore: real("overall_score").notNull(),
    dimensions: text("dimensions", { mode: "json" }).$type<FitDimensions>(),
    sponsorship: text("sponsorship", { mode: "json" }).$type<SponsorshipAnalysis>(),
    evidenceMap: text("evidence_map", { mode: "json" }).$type<EvidenceItem[]>(),
    reasons: text("reasons", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    blockers: text("blockers", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    model: text("model"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  },
  (t) => [index("fit_reports_job_idx").on(t.jobId)],
);

export const applications = sqliteTable(
  "applications",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    jobId: integer("job_id").notNull().references(() => jobs.id),
    profileId: integer("profile_id").notNull().references(() => profiles.id),
    status: text("status", {
      enum: ["saved", "applied", "responded", "interview", "offer", "rejected", "discarded"],
    }).notNull().default("saved"),
    notes: text("notes"),
    appliedAt: integer("applied_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  },
  (t) => [uniqueIndex("applications_job_profile_unique").on(t.jobId, t.profileId)],
);

export type SponsorshipPrefs = {
  futureNeeded: boolean;
  applyIfUnclear: boolean;
  rejectExplicitNo: boolean;
};

export type SponsorshipAnalysis = {
  status: "supportive" | "unclear" | "risky" | "hard_block";
  signals: string[];
  reason: string;
};

export type FitDimensions = {
  roleFit: number;
  seniorityFit: number;
  evidenceFit: number;
  sponsorshipFit: number;
};

export type EvidenceItem = {
  requirement: string;
  importance: "core" | "preferred";
  strength: "strong" | "partial" | "adjacent" | "missing";
  evidence: string[];
  guidance: string;
};

export type Profile = typeof profiles.$inferSelect;
export type Resume = typeof resumes.$inferSelect;
export type JobSource = typeof jobSources.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type FitReport = typeof fitReports.$inferSelect;
export type Application = typeof applications.$inferSelect;
