import "server-only";

import { prisma } from "@/lib/utils";
import { buildCandidateProfile, hasCandidateDetails, type CandidateProfile } from "@/app/utils/candidate-profile";

export type LoadedCandidate = {
  profile: CandidateProfile;
  photo?: string;
  aiReview: boolean;
};

/** The user's CV data as the generator sees it (same shape the browser builds). */
export async function loadCandidate(userId: string): Promise<LoadedCandidate> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      workExperience: true,
      projects: true,
      skills: true,
      education: true,
      socialLinks: true,
      cvPreferences: true,
    },
  });
  if (!user) throw new Error("User not found");
  const { password: _password, ...rest } = user;
  // Dates as ISO strings, exactly as the API hands them to the browser.
  const plain = JSON.parse(JSON.stringify(rest));
  const profile = buildCandidateProfile(plain);
  if (!hasCandidateDetails(profile)) {
    throw new PermanentError("Your profile is empty: add your experience and skills before generating CVs.");
  }
  const photo =
    user.cvPreferences?.showPhoto !== false && typeof user.profilePicture === "string" && user.profilePicture.trim()
      ? user.profilePicture
      : undefined;
  return { profile, photo, aiReview: user.cvPreferences?.pipelineAiReview === true };
}

/** An error a retry cannot fix (bad input, missing data): the task fails at once. */
export class PermanentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentError";
  }
}
