import { z } from "zod";

import { POSTING_STATUSES } from "./status";

export { POSTING_STATUSES };

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

export const SaveJobSchema = z.object({
  jobUrl: z.string().trim().url().max(2000).refine((url) => /^https?:\/\//i.test(url), "Only http(s) links"),
  title: text(300).min(1),
  companyName: optionalText(200),
  locationLabel: optionalText(200),
  isRemote: z.boolean().optional().default(false),
  source: optionalText(60),
  salaryLabel: optionalText(120),
  postedAt: optionalText(60),
  // May be empty (LinkedIn lists offers without it): evaluation then reads it from the offer's page.
  description: z.string().trim().max(60_000).nullish().transform((value) => value ?? ""),
  signals: z.record(z.unknown()).nullish(),
});

export const SaveJobsSchema = z.object({
  jobs: z.array(SaveJobSchema).min(1).max(50),
  evaluate: z.boolean().optional().default(true),
});

export const ImportJobSchema = z.object({
  url: z.string().trim().url().max(2000).refine((url) => /^https?:\/\//i.test(url), "Only http(s) links"),
  evaluate: z.boolean().optional().default(true),
});

export const IdsSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(50) });

export const GenerateSchema = z.object({
  items: z.array(z.object({ id: z.string().uuid(), wantsCoverLetter: z.boolean() })).min(1).max(25),
  templateId: z.string().uuid().nullish(),
});

export const UpdatePostingSchema = z
  .object({
    status: z.enum(POSTING_STATUSES).optional(),
    notes: optionalText(5000).optional(),
    wantsCoverLetter: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Nothing to update");

export const UpdateCvSchema = z
  .object({
    html: z.string().max(400_000).optional(),
    coverLetterHtml: z.string().max(40_000).nullable().optional(),
  })
  .refine((value) => value.html !== undefined || value.coverLetterHtml !== undefined, "Nothing to update");

export const firstIssue = (error: z.ZodError) => {
  const issue = error.errors[0];
  return issue ? `${issue.path.join(".") || "body"}: ${issue.message}` : "Invalid request";
};
