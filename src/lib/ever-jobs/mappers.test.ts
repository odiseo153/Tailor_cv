import { describe, expect, it } from "vitest";
import { collapseReposts, filterRelevant } from "./mappers";

const job = (title: string, description = "") => ({ title, description });

describe("filterRelevant", () => {
  it("keeps offers that mention a word of the search, ignoring case and accents", () => {
    const jobs = [job("Backend Developer"), job("Coach - Worldwide", "Sales coaching"), job("Ingeniero", "Desarrollo backend en .NET")];
    expect(filterRelevant(jobs, "backend developer").map((j) => j.title)).toEqual(["Backend Developer", "Ingeniero"]);
  });

  it("matches tech names with symbols and does not drop everything on stopwords", () => {
    expect(filterRelevant([job("C# engineer"), job("Chef")], "C#").map((j) => j.title)).toEqual(["C# engineer"]);
    expect(filterRelevant([job("Chef")], "remote")).toHaveLength(1);
    expect(filterRelevant([job("Good salesperson"), job("Go developer")], "go").map((j) => j.title)).toEqual(["Go developer"]);
  });
});

describe("collapseReposts", () => {
  it("keeps one offer per company and title, listing the countries", () => {
    const post = (locationLabel: string, description: string | null = null) => ({
      title: "Laravel Dev", companyName: "Bluelight", locationLabel, description,
    });
    const result = collapseReposts([post("León, Mexico"), post("Tacna, Peru", "x".repeat(250)), post("Lima, Peru"), { ...post("Remote"), companyName: "Other" }]);
    expect(result).toHaveLength(2);
    expect(result[0].description).toHaveLength(250);
    expect(result[0].locationLabel).toBe("Mexico, Peru (3)");
  });
});
