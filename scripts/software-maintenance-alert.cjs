"use strict";

const fs = require("node:fs");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const TITLE = "Spontaan - softwareonderhoud aandacht vereist";
const MARKER = "<!-- spontaan-maintenance-monitor-v1 -->";

function alertState(report, failed = false) {
  if (!failed && Array.isArray(report?.openActions)) {
    const rank = {
      green: 0,
      yellow: 1,
      unknown: 2,
      orange: 3,
      red: 4
    };

    const actions = [...report.openActions]
      .sort((a, b) =>
        a.code.localeCompare(b.code)
      );

    const priority = actions.reduce(
      (highest, action) =>
        rank[action.level] > rank[highest]
          ? action.level : highest,
      "green"
    );

    const fingerprint = crypto
      .createHash("sha256")
      .update(JSON.stringify(actions))
      .digest("hex");

    return {
      active: actions.length > 0,
      fingerprint,
      priority,
      failed: false
    };
  }

  const risk = report?.risk;

  const actionable = (risk?.signals || [])
    .filter(s =>
      ["orange", "red", "unknown"].includes(s.level)
    )
    .map(s => ({
      code: s.code,
      level: s.level,
      reason: s.reason
    }))
    .sort((a, b) => a.code.localeCompare(b.code));

  const advisories = [];

  for (const audit of report?.audits || []) {
    for (const vulnerability of audit.vulnerabilities || []) {
      for (const advisory of vulnerability.advisories || []) {
        const identity = advisory.url ||
          advisory.source || advisory.title;

        if (identity) {
          advisories.push(String(identity));
        }
      }
    }
  }

  const identities = [...new Set(advisories)].sort();

  const active = failed ||
    !risk ||
    actionable.length > 0 ||
    identities.length > 0;

  const state = {
    failed,
    priority: risk?.priority || "unknown",
    actionable,
    advisories: identities
  };

  const fingerprint = crypto
    .createHash("sha256")
    .update(JSON.stringify(state))
    .digest("hex");

  return {
    active,
    fingerprint,
    priority: state.priority,
    failed
  };
}

function gh(args, input) {
  const result = spawnSync("gh", args, {
    encoding: "utf8",
    input,
    timeout: 60000,
    maxBuffer: 8 * 1024 * 1024
  });

  if (result.status !== 0 || result.error) {
    throw new Error("GitHub-signaleringsactie mislukt");
  }

  return (result.stdout || "").trim();
}

function main() {
  const file = process.argv[2];
  const failed = process.argv[3] !== "success";

  let report = null;

  if (file && fs.existsSync(file)) {
    report = JSON.parse(fs.readFileSync(file, "utf8"));
  }

  const state = alertState(report, failed);

  const issues = JSON.parse(gh([
    "issue", "list",
    "--state", "open",
    "--limit", "100",
    "--search", TITLE + " in:title",
    "--json", "number,title,body"
  ]));

  const matching = issues.filter(issue =>
    issue.title === TITLE &&
    issue.body?.includes(MARKER)
  );

  if (matching.length > 1) {
    throw new Error("Meerdere onderhoudssignalen gevonden");
  }

  const current = matching[0];

  if (!state.active) {
    if (current) {
      gh([
        "issue", "close", String(current.number),
        "--comment",
        "De laatste automatische controle vereist geen actief onderhoudssignaal meer."
      ]);
    }

    console.log("Geen actief onderhoudssignaal");
    return;
  }

  const fingerprintMarker =
    "<!-- fingerprint:" + state.fingerprint + " -->";

  if (current?.body?.includes(fingerprintMarker)) {
    console.log("Ongewijzigd signaal; geen herhaalmelding");
    return;
  }

  const message = [
    MARKER,
    fingerprintMarker,
    "De automatische onderhoudscontrole vraagt aandacht.",
    "",
    "Onderhoudsprioriteit: " + state.priority,
    "Controle mislukt: " + (state.failed ? "ja" : "nee"),
    "",
    "Bekijk de beveiligde softwareonderhoudsrapportage.",
    "Controleer ook de laatste GitHub Actions-uitvoering.",
    "",
    "Er worden geen automatische software-updates uitgevoerd."
  ].join("\n");

  if (!current) {
    gh([
      "issue", "create",
      "--title", TITLE,
      "--body-file", "-"
    ], message);

    console.log("Nieuw onderhoudssignaal aangemaakt");
    return;
  }

  gh([
    "issue", "comment", String(current.number),
    "--body",
    "De onderhoudssituatie is gewijzigd. " +
      "Beoordeel de actuele beveiligde rapportage."
  ]);

  gh([
    "issue", "edit", String(current.number),
    "--body-file", "-"
  ], message);

  console.log("Bestaand onderhoudssignaal bijgewerkt");
}

module.exports = { alertState };

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
