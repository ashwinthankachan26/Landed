"use client";

import { useActionState } from "react";
import { saveOnboarding, type ActionState } from "@/app/actions";

type Defaults = {
  name: string;
  email: string;
  location: string;
  graduation: string;
  workAuthorization: string;
  sponsorshipNeeded: boolean;
  applyIfUnclear: boolean;
  targetRoles: string;
  avoidRoles: string;
  preferredLocations: string;
  experienceYears: number;
  narrative: string;
  dealBreakers: string;
  resume: string;
};

const inputClass =
  "w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none";
const labelClass = "block text-sm font-medium text-zinc-300 mb-1.5";

export function OnboardingForm({ defaults }: { defaults: Defaults }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(saveOnboarding, {
    ok: true,
    message: "",
  });

  return (
    <form action={formAction} className="space-y-8">
      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-amber-400">Basics</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="name">Full name *</label>
            <input id="name" name="name" defaultValue={defaults.name} className={inputClass} required />
          </div>
          <div>
            <label className={labelClass} htmlFor="email">Email *</label>
            <input id="email" name="email" type="email" defaultValue={defaults.email} className={inputClass} required />
          </div>
          <div>
            <label className={labelClass} htmlFor="location">Location</label>
            <input id="location" name="location" defaultValue={defaults.location} placeholder="Boston, MA" className={inputClass} />
          </div>
          <div>
            <label className={labelClass} htmlFor="graduation">Graduation (if student)</label>
            <input id="graduation" name="graduation" defaultValue={defaults.graduation} placeholder="December 2026" className={inputClass} />
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-amber-400">Work authorization</h2>
        <div>
          <label className={labelClass} htmlFor="workAuthorization">Current status</label>
          <input
            id="workAuthorization"
            name="workAuthorization"
            defaultValue={defaults.workAuthorization}
            placeholder="F-1 (CPT active, OPT eligible)"
            className={inputClass}
          />
        </div>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              name="sponsorshipNeeded"
              defaultChecked={defaults.sponsorshipNeeded}
              className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 accent-amber-400"
            />
            I will need visa sponsorship in the future (e.g. H-1B)
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              name="applyIfUnclear"
              defaultChecked={defaults.applyIfUnclear}
              className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 accent-amber-400"
            />
            Still consider jobs where sponsorship isn&apos;t mentioned
          </label>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-amber-400">Targeting</h2>
        <div>
          <label className={labelClass} htmlFor="targetRoles">Target roles (comma-separated)</label>
          <input
            id="targetRoles"
            name="targetRoles"
            defaultValue={defaults.targetRoles}
            placeholder="Backend Software Engineer, Cloud Engineer, Platform Engineer"
            className={inputClass}
          />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="avoidRoles">Roles to avoid</label>
            <input id="avoidRoles" name="avoidRoles" defaultValue={defaults.avoidRoles} placeholder="QA, Support, Sales Engineer" className={inputClass} />
          </div>
          <div>
            <label className={labelClass} htmlFor="experienceYears">Years of experience</label>
            <input
              id="experienceYears"
              name="experienceYears"
              type="number"
              step="0.5"
              min="0"
              defaultValue={defaults.experienceYears}
              className={inputClass}
            />
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="preferredLocations">Preferred locations</label>
          <input
            id="preferredLocations"
            name="preferredLocations"
            defaultValue={defaults.preferredLocations}
            placeholder="Boston, New York, Remote"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="dealBreakers">Deal-breakers (one per line)</label>
          <textarea id="dealBreakers" name="dealBreakers" defaultValue={defaults.dealBreakers} rows={2} className={inputClass} />
        </div>
        <div>
          <label className={labelClass} htmlFor="narrative">
            What makes you stand out? (used verbatim by the evaluator)
          </label>
          <textarea id="narrative" name="narrative" defaultValue={defaults.narrative} rows={3} className={inputClass} />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-amber-400">Resume</h2>
        <div>
          <label className={labelClass} htmlFor="resume">
            Paste your resume (markdown or plain text) *
          </label>
          <textarea
            id="resume"
            name="resume"
            defaultValue={defaults.resume}
            rows={16}
            className={`${inputClass} font-mono text-xs leading-relaxed`}
            placeholder="# Jane Doe&#10;## Experience&#10;..."
            required
          />
        </div>
      </section>

      {!state.ok && state.message && (
        <p className="rounded-md border border-rose-800 bg-rose-950/50 px-3 py-2 text-sm text-rose-300">{state.message}</p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-amber-400 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-300 disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save profile"}
      </button>
    </form>
  );
}
