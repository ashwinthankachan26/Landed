import { getPrimaryResume, getProfile } from "@/lib/queries";
import { OnboardingForm } from "./onboarding-form";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const profile = await getProfile();
  const resume = profile ? await getPrimaryResume(profile.id) : undefined;

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight">
        {profile ? "Your profile" : "Welcome — let's set you up"}
      </h1>
      <p className="mt-2 text-sm text-zinc-400">
        Everything the fit engine knows about you comes from this page. The more honest and complete it is, the
        better the evaluations.
      </p>
      <div className="mt-8">
        <OnboardingForm
          defaults={{
            name: profile?.name ?? "",
            email: profile?.email ?? "",
            location: profile?.location ?? "",
            graduation: profile?.graduation ?? "",
            workAuthorization: profile?.workAuthorization ?? "",
            sponsorshipNeeded: profile?.sponsorship.futureNeeded ?? true,
            applyIfUnclear: profile?.sponsorship.applyIfUnclear ?? true,
            targetRoles: profile?.targetRoles.join(", ") ?? "",
            avoidRoles: profile?.avoidRoles.join(", ") ?? "",
            preferredLocations: profile?.preferredLocations.join(", ") ?? "",
            experienceYears: profile?.experienceYears ?? 0,
            narrative: profile?.narrative ?? "",
            dealBreakers: profile?.dealBreakers.join("\n") ?? "",
            resume: resume?.contentMd ?? "",
          }}
        />
      </div>
    </div>
  );
}
