import { describe, expect, it } from "vitest";
import { extractOfferText, htmlToText, keywordReport, offerTerms, runCvChecks, unsupportedClaims } from "./checks";

describe("keywordReport", () => {
  it("splits offer terms into matched, missing but supported, and gaps", () => {
    const report = keywordReport(
      "Backend developer with C# and .NET, PostgreSQL, Supabase",
      ["C#", ".NET", "Docker", "Kubernetes", "PostgreSQL", "Supabase"],
      "Skills: C#, .NET, Docker, PostgreSQL",
    );
    expect(report.matched).toEqual(["C#", ".NET", "PostgreSQL"]);
    expect(report.unsupportedInCv).toEqual(["Supabase"]);
    expect(report.missingSupported).toEqual(["Docker"]);
    expect(report.gaps).toEqual(["Kubernetes"]);
    expect(report.score).toBe(75);
  });

  it("matches whole terms only, ignoring case and accents", () => {
    const report = keywordReport("JavaScript y gestión de proyectos", ["Java", "Gestion de proyectos", "Go"], "good, gestion de proyectos");
    expect(report.matched).toEqual(["Gestion de proyectos"]);
    expect(report.gaps).toEqual(["Java", "Go"]);
  });

  it("scores 100 when the candidate supports no offer term", () => {
    expect(keywordReport("", ["Rust"], "").score).toBe(100);
  });
});

describe("offerTerms", () => {
  it("merges keywords, skills and tools, drops long phrases and duplicates", () => {
    expect(
      offerTerms({
        keywords: ["React", "experience leading large cross functional teams", "Remote"],
        skills: ["react", "Node.js"],
        tools: ["Jira"],
      }),
    ).toEqual(["React", "Node.js", "Jira"]);
  });
});

describe("unsupportedClaims", () => {
  it("flags figures, certifications and years the candidate data lacks", () => {
    const claims = unsupportedClaims(
      "Cut costs by 40% for 12 clients. AWS Certified Solutions Architect. Since 2015. Improved speed 25%.",
      "Improved speed 25%. Worked 2019-2024.",
    );
    expect(claims.numbers).toEqual(["12", "40%"]);
    expect(claims.certifications).toEqual(["AWS Certified Solutions Architect"]);
    expect(claims.years).toEqual(["2015"]);
  });

  it("is clean when every fact is in the data", () => {
    const checks = runCvChecks("<p>Led 5 teams, 30% faster, 2020</p>", null, { a: "5 teams 30% faster 2020" });
    expect(checks.clean).toBe(true);
  });
});

describe("htmlToText", () => {
  it("drops styles and tags and decodes entities", () => {
    expect(htmlToText("<style>p{}</style><h1>Ana</h1><p>R&amp;D &lt;3</p>")).toBe("Ana\nR&D <3");
  });
});

describe("extractOfferText", () => {
  it("takes LinkedIn's description block and drops the page chrome", () => {
    const html = '<body><nav>Sign in</nav><div class="show-more-less-html__markup relative">We need a <strong>Laravel</strong> developer.<br>Remote.</div>\n<button>Show more</button><footer>Cookies</footer></body>';
    expect(extractOfferText(html)).toBe("We need a Laravel developer.\nRemote.");
  });

  it("falls back to the main text", () => {
    expect(extractOfferText("<html><body><header>Logo</header><main><h1>Dev</h1><p>Build APIs</p></main></body></html>")).toBe("Dev\nBuild APIs");
  });
});

describe("qualityReport", () => {
  it("names stock phrases, letter length, dashes and repeated words", async () => {
    const { qualityReport } = await import("./checks");
    const letter = `<p>Dear team,</p><p>I am excited to apply — I am a team player — truly.</p>`;
    const report = qualityReport("<ul><li>Built services and maintained services daily</li></ul><p>Results-driven engineer</p>", letter);
    expect(report.letterWords).toBeLessThan(250);
    expect(report.defects.join("\n")).toMatch(/CV uses stock phrases: results-driven/);
    expect(report.defects.join("\n")).toMatch(/Repeated word in one bullet \(services\)/);
    expect(report.defects.join("\n")).toMatch(/Cover letter uses stock phrases: i am excited, team player/);
    expect(report.defects.join("\n")).toMatch(/2 em dashes/);
  });

  it("passes plain, specific writing", async () => {
    const { qualityReport } = await import("./checks");
    expect(qualityReport("<ul><li>Built a billing API in Laravel</li></ul>").defects).toEqual([]);
  });
});
