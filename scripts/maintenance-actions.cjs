"use strict";

const crypto = require("node:crypto");
const view = require("../admin/software-maintenance-view.js");

function digest(value) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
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
        packages: packageEvidence,
        advisories: advisoryEvidence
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
