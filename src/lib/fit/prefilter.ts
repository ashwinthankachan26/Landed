import type { Job, Profile, SponsorshipAnalysis } from "@/db/schema";

// Stage 1 of the fit engine: deterministic, free, runs on every job.
// Its only job is to catch hard disqualifiers and obvious mismatches so the
// LLM stage (which costs money) only sees plausible candidates.
// Everything here is driven by the JD text + the user's profile — no
// candidate-specific keywords may ever be hardcoded in this file.

export type PrefilterResult = {
  decision: "skip" | "proceed";
  score: number; // 0..1 — coarse plausibility, NOT a fit score
  sponsorship: SponsorshipAnalysis;
  seniority: SeniorityAssessment;
  roleFit: RoleFitAssessment;
  blockers: string[];
  reasons: string[];
};

export type SeniorityAssessment = {
  level: "early_career" | "mid" | "senior_plus" | "unclear";
  requiredYears: number | null;
  fits: boolean;
  reason: string;
};

export type RoleFitAssessment = {
  matchedTargets: string[];
  matchedAvoids: string[];
  fits: boolean;
  reason: string;
};

const SPONSORSHIP_BLOCK_PATTERNS: Array<{ pattern: RegExp; signal: string }> = [
  { pattern: /not\s+(?:able|available)\s+to\s+sponsor/i, signal: "states it cannot sponsor" },
  { pattern: /(?:unable|not able)\s+to\s+(?:provide|offer)?\s*(?:visa\s+)?sponsorship/i, signal: "unable to provide sponsorship" },
  { pattern: /no\s+(?:visa\s+)?sponsorship/i, signal: "explicit 'no sponsorship'" },
  { pattern: /(?:cannot|can ?not|won't|will not)\s+sponsor/i, signal: "explicit 'cannot/will not sponsor'" },
  { pattern: /without\s+(?:the\s+need\s+for\s+|requiring\s+)?(?:visa\s+)?sponsorship/i, signal: "requires authorization without sponsorship" },
  { pattern: /sponsorship\s+is\s+not\s+(?:available|offered|provided)/i, signal: "sponsorship not available" },
  { pattern: /must\s+be\s+(?:a\s+)?(?:u\.?s\.?\s+citizen|us\s+citizen)/i, signal: "US citizenship required" },
  { pattern: /(?:u\.?s\.?\s+)?citizen(?:ship)?\s+(?:is\s+)?required/i, signal: "citizenship required" },
  { pattern: /green\s*card\s+(?:holders?\s+)?(?:only|required)/i, signal: "green card required" },
  { pattern: /(?:active\s+)?(?:secret|top\s+secret|ts\/sci)\s+(?:security\s+)?clearance/i, signal: "security clearance required (needs citizenship)" },
  { pattern: /citizens?\s+or\s+(?:permanent\s+residents?|green\s*card)/i, signal: "citizens or permanent residents only" },
];

const SPONSORSHIP_POSITIVE_PATTERNS: Array<{ pattern: RegExp; signal: string }> = [
  { pattern: /(?:visa\s+)?sponsorship\s+(?:is\s+)?(?:available|offered|provided)/i, signal: "sponsorship available" },
  { pattern: /(?:will|can|do)\s+sponsor/i, signal: "will sponsor" },
  { pattern: /h-?1b/i, signal: "mentions H-1B" },
  { pattern: /\b(?:opt|cpt|stem\s+opt)\b/i, signal: "mentions OPT/CPT" },
  { pattern: /e-?verify/i, signal: "E-Verify employer (often OPT-friendly)" },
];

const SENIOR_TITLE_PATTERN = /\b(senior|sr\.?|staff|principal|lead|architect|manager|director|head\s+of|vp)\b/i;
const EARLY_CAREER_PATTERN =
  /\b(new\s+grad|university\s+grad|early\s+career|entry[\s-]level|junior|associate|intern(?:ship)?|co-?op|engineer\s+i\b|engineer\s+1\b)\b/i;

export function analyzeSponsorship(text: string, profile: Profile): SponsorshipAnalysis {
  const blockSignals = SPONSORSHIP_BLOCK_PATTERNS.filter(({ pattern }) => pattern.test(text)).map((p) => p.signal);
  const positiveSignals = SPONSORSHIP_POSITIVE_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(
    (p) => p.signal,
  );

  if (!profile.sponsorship.futureNeeded) {
    return { status: "supportive", signals: [], reason: "Profile does not require sponsorship." };
  }
  if (blockSignals.length > 0 && positiveSignals.length === 0) {
    return {
      status: "hard_block",
      signals: blockSignals,
      reason: `JD contains sponsorship blockers: ${blockSignals.join("; ")}.`,
    };
  }
  if (blockSignals.length > 0) {
    return {
      status: "risky",
      signals: [...blockSignals, ...positiveSignals],
      reason: "JD has mixed sponsorship signals — needs human judgment.",
    };
  }
  if (positiveSignals.length > 0) {
    return {
      status: "supportive",
      signals: positiveSignals,
      reason: `Positive sponsorship signals: ${positiveSignals.join("; ")}.`,
    };
  }
  return {
    status: "unclear",
    signals: [],
    reason: "JD is silent on sponsorship — verify before investing time.",
  };
}

export function assessSeniority(title: string, text: string, profile: Profile): SeniorityAssessment {
  const myYears = profile.experienceYears ?? 0;
  const yearsMatch = text.match(/(\d{1,2})\s*\+?\s*years?\s+(?:of\s+)?(?:relevant\s+|professional\s+|industry\s+)?experience/i);
  const requiredYears = yearsMatch ? parseInt(yearsMatch[1], 10) : null;

  if (SENIOR_TITLE_PATTERN.test(title)) {
    const fits = myYears >= 5;
    return {
      level: "senior_plus",
      requiredYears,
      fits,
      reason: fits ? "Senior title matches experience." : `Title signals senior+ role; profile has ~${myYears} yrs.`,
    };
  }
  if (EARLY_CAREER_PATTERN.test(`${title} ${text.slice(0, 2000)}`)) {
    return { level: "early_career", requiredYears, fits: myYears <= 3, reason: "Early-career signals in posting." };
  }
  if (requiredYears !== null) {
    const fits = myYears + 1.5 >= requiredYears; // a stretch of ~1.5yrs is applyable
    return {
      level: requiredYears >= 5 ? "senior_plus" : "mid",
      requiredYears,
      fits,
      reason: `Requires ${requiredYears}+ yrs; profile has ~${myYears}.`,
    };
  }
  return { level: "unclear", requiredYears: null, fits: true, reason: "No clear seniority signal — let deep eval judge." };
}

export function assessRoleFit(title: string, text: string, profile: Profile): RoleFitAssessment {
  const haystack = `${title}\n${text}`.toLowerCase();
  const matchedTargets = termsMatching(profile.targetRoles, haystack, title.toLowerCase());
  const matchedAvoids = termsMatching(profile.avoidRoles, title.toLowerCase(), title.toLowerCase());

  if (matchedAvoids.length > 0) {
    return {
      matchedTargets,
      matchedAvoids,
      fits: false,
      reason: `Title matches avoid-list: ${matchedAvoids.join(", ")}.`,
    };
  }
  if (profile.targetRoles.length === 0) {
    return { matchedTargets, matchedAvoids, fits: true, reason: "No target roles configured — passing through." };
  }
  if (matchedTargets.length > 0) {
    return { matchedTargets, matchedAvoids, fits: true, reason: `Matches targets: ${matchedTargets.join(", ")}.` };
  }
  return {
    matchedTargets,
    matchedAvoids,
    fits: false,
    reason: "No overlap with target roles.",
  };
}

/** Break configured role phrases into significant words and match them against the JD. */
function termsMatching(configured: string[], haystack: string, title: string): string[] {
  const matches = new Set<string>();
  for (const phrase of configured) {
    const clean = phrase.trim().toLowerCase();
    if (!clean) continue;
    if (haystack.includes(clean) || title.includes(clean)) {
      matches.add(phrase);
      continue;
    }
    // "Backend Software Engineer" should still match "Software Engineer, Backend Platform"
    const words = clean.split(/[\s/(),-]+/).filter((w) => w.length > 3 && !GENERIC_WORDS.has(w));
    if (words.length > 0 && words.every((w) => haystack.includes(w))) {
      matches.add(phrase);
    }
  }
  return [...matches];
}

const GENERIC_WORDS = new Set(["engineer", "developer", "leaning", "role", "roles", "with"]);

export function runPrefilter(job: Job, profile: Profile): PrefilterResult {
  const text = `${job.title}\n${job.location ?? ""}\n${job.descriptionMd ?? ""}`;
  const sponsorship = analyzeSponsorship(text, profile);
  const seniority = assessSeniority(job.title, text, profile);
  const roleFit = assessRoleFit(job.title, job.descriptionMd ?? "", profile);

  const blockers: string[] = [];
  if (sponsorship.status === "hard_block" && profile.sponsorship.rejectExplicitNo) {
    blockers.push(sponsorship.reason);
  }
  if (!roleFit.fits && roleFit.matchedAvoids.length > 0) {
    blockers.push(roleFit.reason);
  }
  if (job.status === "closed") {
    blockers.push("Posting is closed.");
  }

  const reasons = [sponsorship.reason, seniority.reason, roleFit.reason];

  if (blockers.length > 0) {
    return { decision: "skip", score: 0, sponsorship, seniority, roleFit, blockers, reasons };
  }

  let score = 0.5;
  if (roleFit.fits && roleFit.matchedTargets.length > 0) score += 0.25;
  else if (!roleFit.fits) score -= 0.3;
  if (seniority.fits) score += 0.15;
  else score -= 0.35;
  if (sponsorship.status === "supportive") score += 0.1;
  if (sponsorship.status === "risky") score -= 0.15;
  if (!job.descriptionMd || job.descriptionMd.length < 400) score -= 0.2;

  score = Math.max(0, Math.min(1, score));

  // Deeply implausible jobs don't deserve an LLM call either.
  if (score < 0.25) {
    return {
      decision: "skip",
      score,
      sponsorship,
      seniority,
      roleFit,
      blockers: ["Pre-filter plausibility too low to justify deep evaluation."],
      reasons,
    };
  }

  return { decision: "proceed", score, sponsorship, seniority, roleFit, blockers, reasons };
}
