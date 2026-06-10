import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { Job, Profile, Resume } from "@/db/schema";
import type { PrefilterResult } from "./prefilter";

// Stage 2 of the fit engine: LLM evaluation with a structured rubric.
// Only runs on jobs that pass the deterministic pre-filter, and only when
// ANTHROPIC_API_KEY is configured.

export const DEFAULT_FIT_MODEL = "claude-opus-4-8";

const DeepEvaluationSchema = z.object({
  requirements: z
    .array(
      z.object({
        requirement: z.string().describe("One concrete requirement extracted from the JD, quoted or closely paraphrased"),
        importance: z.enum(["core", "preferred"]),
        strength: z
          .enum(["strong", "partial", "adjacent", "missing"])
          .describe("strong = resume has direct proof; partial = related but weaker; adjacent = transferable; missing = no evidence. NEVER invent evidence."),
        evidence: z
          .array(z.string())
          .describe("Verbatim or near-verbatim lines from the resume that prove this. Empty if strength is missing."),
        guidance: z.string().describe("One sentence: how to address this in the application, honestly"),
      }),
    )
    .describe("8-15 of the most decision-relevant requirements"),
  sponsorship: z.object({
    status: z.enum(["supportive", "unclear", "risky", "hard_block"]),
    signals: z.array(z.string()),
    reason: z.string(),
  }),
  dimensions: z.object({
    roleFit: z.number().describe("0-1: does this role match the candidate's target role family"),
    seniorityFit: z.number().describe("0-1: does the level match the candidate's experience"),
    evidenceFit: z.number().describe("0-1: share of core requirements with strong/partial evidence"),
    sponsorshipFit: z.number().describe("0-1: 1 = sponsorship clearly fine, 0 = blocked"),
  }),
  overallScore: z.number().describe("0-5 overall fit, weighted toward evidenceFit and sponsorshipFit"),
  decision: z.enum(["apply", "maybe", "skip"]),
  reasons: z.array(z.string()).describe("3-6 plain-language reasons explaining the decision"),
  blockers: z.array(z.string()).describe("Hard blockers, empty if none"),
});

export type DeepEvaluation = z.infer<typeof DeepEvaluationSchema>;

export function hasApiKey(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function fitModel(): string {
  return process.env.FIT_MODEL || DEFAULT_FIT_MODEL;
}

const SYSTEM_PROMPT = `You are the evaluation engine of a job-application copilot for international students in the US who need visa sponsorship (F-1 / CPT / OPT / future H-1B).

You behave like a careful, honest senior recruiter:
- You map every important JD requirement to REAL evidence in the candidate's resume. You never invent, embellish, or assume experience that isn't written there.
- You take sponsorship risk seriously. "Must be authorized to work without sponsorship" is a hard block when the candidate needs future sponsorship. Silence on sponsorship is "unclear", not "fine".
- You protect the candidate's time: recommend "apply" only when the evidence genuinely supports a competitive application (overall >= 4.0 and most core requirements covered). "maybe" means a human should decide. "skip" means the application would waste both the candidate's and the recruiter's time.
- Your reasons must be specific enough that the candidate learns something from each evaluation, e.g. which gap to close.`;

export async function runDeepEvaluation(params: {
  job: Job;
  profile: Profile;
  resume: Resume;
  prefilter: PrefilterResult;
}): Promise<DeepEvaluation> {
  const { job, profile, resume, prefilter } = params;
  const client = new Anthropic();

  const userMessage = [
    `# Candidate profile`,
    `- Work authorization: ${profile.workAuthorization ?? "unknown"}`,
    `- Needs future sponsorship: ${profile.sponsorship.futureNeeded ? "YES" : "no"}`,
    `- Target roles: ${profile.targetRoles.join(", ") || "not specified"}`,
    `- Experience: ~${profile.experienceYears ?? 0} years`,
    profile.graduation ? `- Graduation: ${profile.graduation}` : null,
    profile.narrative ? `- Self-description: ${profile.narrative}` : null,
    profile.dealBreakers.length ? `- Deal-breakers: ${profile.dealBreakers.join("; ")}` : null,
    ``,
    `# Resume`,
    resume.contentMd,
    ``,
    `# Job posting`,
    `Company: ${job.company}`,
    `Title: ${job.title}`,
    `Location: ${job.location ?? "unknown"}`,
    ``,
    job.descriptionMd ?? "(no description text)",
    ``,
    `# Pre-filter signals (deterministic, advisory)`,
    `Sponsorship: ${prefilter.sponsorship.status} — ${prefilter.sponsorship.reason}`,
    `Seniority: ${prefilter.seniority.reason}`,
    `Role: ${prefilter.roleFit.reason}`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  const response = await client.messages.parse({
    model: fitModel(),
    max_tokens: 8192,
    thinking: { type: "adaptive" },
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userMessage }],
    output_config: { format: zodOutputFormat(DeepEvaluationSchema) },
  });

  if (!response.parsed_output) {
    throw new Error("Deep evaluation returned no structured output (possible refusal or truncation).");
  }
  return normalizeEvaluation(response.parsed_output);
}

function normalizeEvaluation(raw: DeepEvaluation): DeepEvaluation {
  const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
  return {
    ...raw,
    dimensions: {
      roleFit: clamp01(raw.dimensions.roleFit),
      seniorityFit: clamp01(raw.dimensions.seniorityFit),
      evidenceFit: clamp01(raw.dimensions.evidenceFit),
      sponsorshipFit: clamp01(raw.dimensions.sponsorshipFit),
    },
    overallScore: Math.max(0, Math.min(5, raw.overallScore)),
  };
}
