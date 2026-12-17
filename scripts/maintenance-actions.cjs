"use strict";

const crypto = require("node:crypto");
const view = require("../admin/software-maintenance-view.js");

function digest(value) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
}

function relevantEvidence(report, subject, packages, advisories) {
  const assessment = report.risk?.assessments;

  if (!Array.isArray(assessment)) {
    return {
      packages,
      advisories,
      audits: report.audits || []
    };
  }

  let selected;

  if (subject === "Onderhoudsachterstand") {
    selected = assessment.filter(p => p.backlog);
  } else if (subject === "Major-updates") {
    selected = assessment.filter(p => p.backlog && p.major);
  } else if (assessment.some(p => p.group === subject)) {
    selected = assessment.filter(p => p.group === subject);
  } else if (subject === "Sanity Studio") {
    selected = assessment.filter(p =>
      p.package === "sanity" ||
      p.package.startsWith("@sanity/") ||
      ["react", "react-dom", "styled-components",
        "@types/react"].includes(p.package)
    );
  } else if (subject === "Testautomatisering") {
    selected = assessment.filter(p =>
      ["@playwright/test", "@axe-core/playwright",
        "lighthouse"].includes(p.package)
    );
  } else if (subject === "TypeScript en linting") {
    selected = assessment.filter(p =>
      ["typescript", "@types/node", "eslint",
        "@sanity/eslint-config-studio"].includes(p.package)
    );
  } else if (subject.endsWith(" - beveiliging")) {
    const area = subject.slice(0, -" - beveiliging".length);
    selected = assessment.filter(p => p.area === area);
  } else {
    selected = assessment;
  }

  const areas = new Set(selected.map(p => p.area));

  const identities = new Set(
    selected.map(p => JSON.stringify([p.area, p.package]))
  );

  return {
    packages: packages.filter(p =>
      identities.has(JSON.stringify([p[0], p[1]]))
    ),
    advisories: advisories.filter(a => areas.has(a[0])),
    audits: (report.audits || [])
      .filter(a => areas.has(a.area))
      .map(a => [a.area, a.status, a.counts])
      .sort((a, b) => a[0].localeCompare(b[0]))
  };
}

function buildActions(report) {
  const rows = view.riskRows(
    report.risk,
    report.audits
  );

  const packageEvidence = (report.packages || [])
    .map(p => [
      p.area, p.package, p.current, p.latest
    ])
    .sort((a, b) =>
      JSON.stringify(a).localeCompare(JSON.stringify(b))
    );

  const advisoryEvidence = [];

  for (const audit of report.audits || []) {
    for (const vulnerability of audit.vulnerabilities || []) {
      for (const advisory of vulnerability.advisories || []) {
        advisoryEvidence.push([
          audit.area,
          vulnerability.package,
          advisory.url || advisory.source || advisory.title,
          advisory.severity || vulnerability.severity,
          advisory.range || vulnerability.range || null
        ]);
      }
    }
  }

  advisoryEvidence.sort((a, b) =>
    JSON.stringify(a).localeCompare(JSON.stringify(b))
  );

  return rows
    .filter(row => row.level !== "green")
    .map(row => ({
      action_key: digest(row.subject),
      fingerprint: digest({
        subject: row.subject,
        priority: row.level,
        finding: row.finding,
        evidence: relevantEvidence(
          report, row.subject,
          packageEvidence, advisoryEvidence
        )
      }),
      priority: row.level,
      subject: row.subject,
      finding: row.finding,
      recommendation: row.action
    }));
}

function completeMeasurement(report) {
  return Boolean(
    report?.risk &&
    !report.risk.incomplete &&
    !report.risk.stale &&
    ["Website", "Studio"].every(area =>
      report.audits?.some(a =>
        a.area === area &&
        a.status === "measured" &&
        Number.isInteger(a.counts?.total)
      )
    ) &&
    report.packages?.length &&
    report.packages.every(
      p => p.current && p.latest
    )
  );
}

module.exports = {
  buildActions,
  completeMeasurement
};
