-- AlterTable
ALTER TABLE "CvPreferences" ADD COLUMN     "pipelineAiReview" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "cv_histories" ADD COLUMN     "checks" JSONB,
ADD COLUMN     "coverLetterHtml" TEXT,
ADD COLUMN     "jobPostingId" TEXT;

-- CreateTable
CREATE TABLE "JobPosting" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "company" TEXT,
    "location" TEXT,
    "isRemote" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT,
    "salary" TEXT,
    "postedAt" TEXT,
    "description" TEXT NOT NULL,
    "signals" JSONB,
    "status" TEXT NOT NULL DEFAULT 'new',
    "fitScore" INTEGER,
    "fitData" JSONB,
    "jobAnalysis" JSONB,
    "wantsCoverLetter" BOOLEAN NOT NULL DEFAULT false,
    "appliedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobPosting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jobPostingId" TEXT,
    "kind" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'queued',
    "payload" JSONB,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "runAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JobPosting_userId_status_idx" ON "JobPosting"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "JobPosting_userId_url_key" ON "JobPosting"("userId", "url");

-- CreateIndex
CREATE INDEX "Task_state_runAfter_idx" ON "Task"("state", "runAfter");

-- CreateIndex
CREATE INDEX "Task_jobPostingId_kind_idx" ON "Task"("jobPostingId", "kind");

-- CreateIndex
CREATE INDEX "cv_histories_jobPostingId_idx" ON "cv_histories"("jobPostingId");

-- AddForeignKey
ALTER TABLE "cv_histories" ADD CONSTRAINT "cv_histories_jobPostingId_fkey" FOREIGN KEY ("jobPostingId") REFERENCES "JobPosting"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobPosting" ADD CONSTRAINT "JobPosting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_jobPostingId_fkey" FOREIGN KEY ("jobPostingId") REFERENCES "JobPosting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

