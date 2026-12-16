-- "selected" is gone: an offer with a generated CV counts as applied, the rest go back to pending.
UPDATE "JobPosting" p
SET "status" = CASE WHEN EXISTS (SELECT 1 FROM "cv_histories" c WHERE c."jobPostingId" = p."id") THEN 'applied' ELSE 'new' END
WHERE p."status" = 'selected';

-- Stages after applying need an application date.
UPDATE "JobPosting"
SET "appliedAt" = COALESCE(
  (SELECT MIN(c."createdAt") FROM "cv_histories" c WHERE c."jobPostingId" = "JobPosting"."id"),
  "updatedAt"
)
WHERE "appliedAt" IS NULL AND "status" IN ('applied', 'interview', 'offer', 'rejected');
