import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { buildCandidateProfile } from "@/app/utils/candidate-profile";
import { buildGenerateCVSystemPrompt, buildGenerateCVUserPrompt } from "@/app/utils/cv-prompts";
import { findHiddenText, validateGeneratedCvHtml } from "./cv-html-validation";

/**
 * Real generation (one AI call per CV) against the running app. Skipped by default:
 *   CV_LIVE=1 [CV_LIVE_URL=http://localhost:3000] [CV_LIVE_OUT=dir] npx vitest run src/lib/cv-generation.live.test.ts
 * The term lists below are test expectations for these fixtures only, not app logic.
 */
const LIVE = process.env.CV_LIVE === "1";
const BASE_URL = process.env.CV_LIVE_URL ?? "http://localhost:3000";

const developer = buildCandidateProfile({
  name: "Ana Gómez",
  email: "ana.gomez@example.com",
  workExperience: [
    { jobTitle: "Desarrolladora Backend", company: "Pagos Andinos", startDate: "2021-02-01",
      description: "Desarrollé y mantuve APIs REST de pagos en Java con Spring Boot y PostgreSQL que procesan las transacciones de más de 300 comercios." },
    { jobTitle: "Desarrolladora Web", company: "Agencia Norte", startDate: "2019-03-01", endDate: "2020-12-31",
      description: "Construí paneles administrativos en PHP con Laravel y MySQL para comercio electrónico." },
  ],
  projects: [{ name: "Facturador", technologies: "C#, .NET, SQL Server", description: "Facturación electrónica para pymes." }],
  skills: ["PHP", "Laravel", "MySQL", "PostgreSQL", "Java", "Spring Boot", "C#", ".NET", "Git", "Docker"].map((name) => ({ name })),
});

const accountant = buildCandidateProfile({
  name: "Luis Pérez",
  email: "luis.perez@example.com",
  workExperience: [
    { jobTitle: "Analista Contable", company: "Distribuidora Sur", startDate: "2020-01-01",
      description: "Realicé los cierres contables mensuales y conciliaciones bancarias en Oracle NetSuite, reduciendo el tiempo de cierre de 8 a 5 días." },
    { jobTitle: "Asistente Contable", company: "Estudio Contable Rivas", startDate: "2017-06-01", endDate: "2019-12-31",
      description: "Registré asientos contables y preparé declaraciones de IVA con SAP Business One." },
  ],
  skills: ["Contabilidad general", "Conciliaciones bancarias", "SAP Business One", "Oracle NetSuite", "Excel avanzado", "NIIF"].map((name) => ({ name })),
});

const CASES = [
  { key: "php", profile: developer, absent: [/\bJava\b(?!Script)/i, /Spring/i, /\.NET/i, /C#/],
    offer: "Desarrollador/a PHP Semi Senior. Responsabilidades: desarrollar APIs REST e integrar pasarelas de pago. Requisitos: PHP 8, Laravel, MySQL, Git, Docker. Deseable: Symfony." },
  { key: "java", profile: developer, absent: [/\bPHP\b/i, /Laravel/i, /\.NET/i, /C#/],
    offer: "Java Backend Developer. Build payment REST APIs. Requirements: Java 17, Spring Boot, PostgreSQL, Docker, Git. Nice to have: Kafka." },
  { key: "contabilidad", profile: accountant, absent: [/NetSuite/i, /Oracle/i],
    offer: "Contador/a Semi Senior. Responsabilidades: cierres contables mensuales, conciliaciones bancarias y declaraciones de impuestos. Requisitos: SAP Business One, Excel avanzado, NIIF." },
];

async function generate(offer: string, profile: ReturnType<typeof buildCandidateProfile>) {
  const messages = [
    { role: "system", content: buildGenerateCVSystemPrompt({ cssFramework: "CSS", language: "es" }) },
    { role: "user", content: buildGenerateCVUserPrompt({ cssFramework: "CSS", ofertaTexto: offer, infoCV: profile, language: "es" }) },
  ];
  const res = await fetch(`${BASE_URL}/api/ai`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages, provider: "deepseek", modelId: "deepseek-v4-pro" }),
  });
  const payload = await res.json();
  if (!res.ok) throw new Error(payload.error ?? `AI request failed (${res.status})`);
  return validateGeneratedCvHtml(payload.content);
}

describe.skipIf(!LIVE)("live CV generation", () => {
  for (const { key, profile, offer, absent } of CASES) {
    it(`${key}: aligned, skills section, single column, nothing hidden`, { timeout: 300_000 }, async () => {
      const html = await generate(offer, profile);
      if (process.env.CV_LIVE_OUT) fs.writeFileSync(path.join(process.env.CV_LIVE_OUT, `cv-${key}.html`), html);
      const text = html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      for (const term of absent) expect(text).not.toMatch(term);
      expect(text).toMatch(/Habilidades técnicas|Technical Skills/i);
      expect(text).not.toMatch(/Symfony|Kafka/i); // offer asks for them, candidate lacks them
      expect(html).not.toMatch(/<table/i);
      expect(findHiddenText(html)).toEqual([]);
      if (key === "contabilidad") expect(text).toMatch(/cierres? contables?/i); // NetSuite experience kept, tool unnamed
      if (key === "php") expect(text).toMatch(/pagos/i); // Java experience kept, technology unnamed
    });
  }
});
