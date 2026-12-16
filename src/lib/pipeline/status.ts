/**
 * Application status of a saved offer. An offer starts "new" (shown as Pending) and becomes
 * "applied" when its CV is generated; only then can it move to interview, offer or rejected.
 * Pure: shared by the API and the UI.
 */
export const POSTING_STATUSES = ["new", "applied", "interview", "offer", "rejected", "discarded"] as const;
export type PostingStatus = (typeof POSTING_STATUSES)[number];

const BEFORE_APPLYING: readonly PostingStatus[] = ["new", "discarded"];
const AFTER_APPLYING: readonly PostingStatus[] = ["applied", "interview", "offer", "rejected", "discarded"];

/** The statuses the user may pick by hand, given whether the offer has been applied to. */
export function allowedStatuses(appliedAt: Date | string | null | undefined): readonly PostingStatus[] {
  return appliedAt ? AFTER_APPLYING : BEFORE_APPLYING;
}

export function canSetStatus(next: PostingStatus, appliedAt: Date | string | null | undefined): boolean {
  return allowedStatuses(appliedAt).includes(next);
}
