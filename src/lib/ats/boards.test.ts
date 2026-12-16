import { describe, expect, it } from "vitest";
import { detectAtsJob, feedUrl, pageTitle, parseAtsJob, parseJsonLdJob } from "./boards";

describe("detectAtsJob", () => {
  it.each([
    ["https://boards.greenhouse.io/acme/jobs/123456", { ats: "greenhouse", token: "acme", jobId: "123456" }],
    ["https://job-boards.eu.greenhouse.io/acme/jobs/42?gh_src=x", { ats: "greenhouse", token: "acme", jobId: "42" }],
    ["https://boards.greenhouse.io/embed/job_app?for=acme&token=77", { ats: "greenhouse", token: "acme", jobId: "77" }],
    ["https://jobs.lever.co/acme/0b5f3c3e-1111-2222-3333-444455556666", { ats: "lever", token: "acme", jobId: "0b5f3c3e-1111-2222-3333-444455556666", eu: false }],
    ["https://jobs.ashbyhq.com/Acme%20Co/0b5f3c3e-1111-2222-3333-444455556666", { ats: "ashby", token: "Acme Co", jobId: "0b5f3c3e-1111-2222-3333-444455556666" }],
    ["https://jobs.smartrecruiters.com/Bosch/744000012345-backend-dev", { ats: "smartrecruiters", token: "Bosch", jobId: "744000012345" }],
    ["https://apply.workable.com/acme/j/AB12CD34EF/", { ats: "workable", token: "acme", jobId: "AB12CD34EF" }],
    ["https://acme.recruitee.com/o/backend-developer", { ats: "recruitee", token: "acme", jobId: "backend-developer" }],
  ])("recognises %s", (url, expected) => {
    expect(detectAtsJob(url)).toEqual(expected);
  });

  it("ignores other sites and board home pages", () => {
    expect(detectAtsJob("https://www.linkedin.com/jobs/view/123")).toBeNull();
    expect(detectAtsJob("https://boards.greenhouse.io/acme")).toBeNull();
    expect(detectAtsJob("https://evilgreenhouse.io/acme/jobs/1")).toBeNull();
    expect(detectAtsJob("not a url")).toBeNull();
  });

  it("builds feed links only on the official API hosts", () => {
    expect(feedUrl({ ats: "greenhouse", token: "acme", jobId: "1" })).toBe("https://boards-api.greenhouse.io/v1/boards/acme/jobs/1");
    expect(feedUrl({ ats: "lever", token: "acme", jobId: "x", eu: true })).toBe("https://api.eu.lever.co/v0/postings/acme/x?mode=json");
  });
});

describe("parseAtsJob", () => {
  it("decodes Greenhouse's escaped HTML", () => {
    const job = parseAtsJob(
      { ats: "greenhouse", token: "acme-co", jobId: "1" },
      { title: "Backend Engineer", content: "&lt;p&gt;Build APIs in &lt;b&gt;Go&lt;/b&gt;&lt;/p&gt;", location: { name: "Remote, LATAM" }, absolute_url: "https://x/1", updated_at: "2026-12-01T10:00:00Z" },
      "https://boards.greenhouse.io/acme-co/jobs/1",
    );
    expect(job).toMatchObject({ title: "Backend Engineer", company: "Acme Co", isRemote: true, description: "Build APIs in Go", postedAt: "2026-12-01" });
  });

  it("returns null when a board no longer lists the job", () => {
    expect(parseAtsJob({ ats: "ashby", token: "acme", jobId: "gone" }, { jobs: [{ id: "other", title: "X" }] }, "u")).toBeNull();
    expect(parseAtsJob({ ats: "smartrecruiters", token: "acme", jobId: "1" }, { name: "X", active: false }, "u")).toBeNull();
  });

  it("joins Lever's lists into the description", () => {
    const job = parseAtsJob(
      { ats: "lever", token: "acme", jobId: "1" },
      { text: "Dev", descriptionPlain: "Intro", lists: [{ text: "Requirements", content: "<li>PHP</li>" }], workplaceType: "remote", createdAt: 1764547200000 },
      "u",
    );
    expect(job?.description).toContain("Requirements\nPHP");
    expect(job?.isRemote).toBe(true);
  });
});

describe("page parsing", () => {
  it("reads schema.org JobPosting data", () => {
    const html = `<script type="application/ld+json">{"@context":"https://schema.org","@type":"JobPosting","title":"Data Analyst","description":"&lt;p&gt;SQL and Python&lt;/p&gt;","hiringOrganization":{"name":"Acme"},"jobLocation":{"address":{"addressLocality":"Lima","addressCountry":"PE"}},"datePosted":"2026-11-30"}</script>`;
    expect(parseJsonLdJob(html, "https://acme.com/jobs/1")).toMatchObject({
      title: "Data Analyst", company: "Acme", location: "Lima, PE", description: "SQL and Python", postedAt: "2026-11-30",
    });
    expect(parseJsonLdJob("<html></html>", "u")).toBeNull();
  });

  it("falls back to the page title", () => {
    expect(pageTitle('<meta property="og:title" content="Dev &amp; Ops">')).toBe("Dev & Ops");
  });
});
