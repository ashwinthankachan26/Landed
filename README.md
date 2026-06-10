# Landed

The job platform built for international students (F-1 / CPT / OPT) — sponsorship-aware job matching, resume tools, and application tracking. Born as a production rewrite of the career-ops CLI pipeline.

## What it does

1. **Discover** — track company job boards (Greenhouse, Lever, Ashby) and scan them for new postings, or paste any single job URL. Ingestion is validated: closed/404 postings are rejected, never scored.
2. **Match** — two-stage fit engine:
   - **Pre-filter** (free, deterministic): sponsorship hard-blockers ("no sponsorship", "US citizens only", clearance...), seniority screening, role-family matching against *your* target/avoid lists. Catches disqualifiers before any money is spent.
   - **Deep evaluation** (LLM, needs `ANTHROPIC_API_KEY`): requirement-by-requirement evidence mapping against your actual resume, sponsorship risk analysis, dimension scores, and an APPLY / MAYBE / SKIP decision with reasons. The evaluator is instructed to never invent evidence.
3. **Track** — saved → applied → interview → offer pipeline per job.

## Run it

```bash
cd webapp
npm install
npx drizzle-kit push       # create/update the SQLite db
cp .env.local.example .env.local   # add ANTHROPIC_API_KEY for deep eval
npm run dev                # http://localhost:3000
```

First visit takes you to onboarding (profile + resume). Then add a board on the Jobs page (e.g. `https://jobs.ashbyhq.com/ramp`), hit **Scan boards**, then **Evaluate new**.

## Stack

Next.js (App Router, server actions) · TypeScript · Drizzle ORM + SQLite (Postgres-ready schema) · Anthropic SDK with structured outputs · Tailwind.

## Layout

```
src/db/            schema + connection
src/lib/ingest/    board scanners, single-URL ingestion, validation
src/lib/fit/       prefilter.ts (stage 1) · deep.ts (stage 2, LLM) · engine.ts (orchestration)
src/app/           pages, server actions, API routes (/api/scan, /api/sources, /api/jobs/...)
```

## API (for automation / cron)

- `POST /api/sources` `{url, company?}` — track a board
- `POST /api/scan` — scan all boards
- `POST /api/jobs/ingest` `{url}` — ingest + evaluate one job URL
- `POST /api/jobs/:id/evaluate` — (re)evaluate a job
