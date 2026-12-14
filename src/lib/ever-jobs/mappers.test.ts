import { describe, expect, it } from "vitest";
import { filterRelevant } from "./mappers";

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
