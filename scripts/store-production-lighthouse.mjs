import fs from "node:fs";

const project =
  "https://wqtpngqematpnswetxxj.supabase.co";

const key = process.env.SPONTAAN_REPORTING_PUBLIC_KEY;
const token = process.env.SPONTAAN_LIGHTHOUSE_TOKEN;

if (!key || !key.startsWith("sb_publishable_") ||
    !token || !/^[0-9a-f]{64}$/.test(token)) {
  throw new Error("Rapportageconfiguratie ontbreekt.");
}

const reportPath = process.argv[2];

if (!reportPath) {
  throw new Error("Geef een Lighthouse JSON-bestand op.");
}

const report = JSON.parse(
  fs.readFileSync(reportPath, "utf8")
);

const requested = new URL(report.requestedUrl);
const final = new URL(report.finalDisplayedUrl || report.finalUrl);

const allowed = [
  "spontaan-angerlo.nl",
  "www.spontaan-angerlo.nl"
];

if (!allowed.includes(requested.hostname) ||
    !allowed.includes(final.hostname) ||
    requested.protocol !== "https:" ||
    final.protocol !== "https:") {
  throw new Error("Geen productiemeting van Spontaan.");
}

if (report.runtimeError) {
  throw new Error("Lighthouse-meting bevat een runtimefout.");
}

const measuredAt = new Date(report.fetchTime);

if (!Number.isFinite(measuredAt.getTime())) {
  throw new Error("Ongeldige meetdatum.");
}

const date = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Amsterdam",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
}).format(measuredAt);

if (date < "2026-12-08") {
  throw new Error("Meting ligt voor de rapportagestart.");
}

function score(category) {
  const value = report.categories?.[category]?.score;

  if (typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < 0 || value > 1) {
    throw new Error("Ongeldige score: " + category);
  }

  return Math.round(value * 100);
}

const row = {
  day: date,
  performance: score("performance"),
  accessibility: score("accessibility"),
  best_practices: score("best-practices"),
  seo: score("seo"),
  measured_at: measuredAt.toISOString()
};

const response = await fetch(
  project +
    "/rest/v1/rpc/submit_website_quality",
  {
    method: "POST",
    headers: {
      apikey: key,
      "Content-Type": "application/json"

    },
    body: JSON.stringify({
      p_token: token,
      p_measured_at: row.measured_at,
      p_performance: row.performance,
      p_accessibility: row.accessibility,
      p_best_practices: row.best_practices,
      p_seo: row.seo
    })
  }
);

if (!response.ok) {
  throw new Error("Opslag mislukt: HTTP " + response.status);
}

console.log("PRODUCTIEMETING OPGESLAGEN:", date);