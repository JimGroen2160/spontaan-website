"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { assessRisk } = require("../scripts/software-risk.cjs");
const { buildActions } = require("../scripts/maintenance-actions.cjs");
const view = require("../admin/software-maintenance-view.js");

const now = Date.parse("2026-12-17T10:00:00Z");

function report(time = now) {
  return {
    runtimeMajor: 24,
    checkedAt: new Date(time).toISOString(),
    packages: [
      ["Website", "@types/node", "24.19.5", "26.6.12"],
      ["Website", "dotenv", "16.6.1", "18.0.10"],
      ["Studio", "sanity", "6.28.2", "7.1.0"],
      ["Studio", "@sanity/vision", "6.28.2", "7.1.0"],
      ["Studio", "typescript", "5.9.3", "7.0.2"],
      ["Website", "lighthouse", "13.8.0", "13.9.0"]
    ].map(([area, packageName, current, latest]) => ({
      area, package: packageName, current, latest
    })),
    audits: ["Website", "Studio"].map(area => ({
      area,
      status: "measured",
      counts: {
        total: 0, low: 0, moderate: 0,
        high: 0, critical: 0
      },
      vulnerabilities: []
    }))
  };
}

function assess(data, time = now) {
  data.risk = assessRisk(data, time);
  return data.risk;
}

function action(data, subject, time = now) {
  assess(data, time);
  return buildActions(data).find(
    item => item.subject === subject
  );
}

test("Node types follow the approved runtime major", () => {
  const risk = assess(report());
  const item = risk.assessments.find(
    p => p.package === "@types/node"
  );

  assert.equal(item.disposition, "compatible-hold");
  assert.equal(item.recommended, "24.19.5");
  assert.equal(item.backlog, false);
});

test("Changed runtime invalidates compatibility decision", () => {
  const data = report();
  data.runtimeMajor = 26;

  const item = assess(data).assessments.find(
    p => p.package === "@types/node"
  );

  assert.equal(item.backlog, true);
});

test("Sanity and Vision share one planned action", () => {
  const data = report();
  assess(data);

  const rows = view.riskRows(data.risk, data.audits);
  const studio = rows.filter(
    row => row.subject === "Sanity Studio en Vision"
  );

  assert.equal(studio.length, 1);
  assert.equal(studio[0].level, "yellow");
  assert.match(studio[0].finding, /sanity/);
  assert.match(studio[0].finding, /@sanity\/vision/);
});

test("Planned reviews remain visible and actionable", () => {
  const data = report();
  const risk = assess(data);

  assert.equal(risk.availableMajorCount, 5);
  assert.equal(risk.majorCount, 0);
  assert.equal(risk.updateCount, 1);
  assert.equal(risk.priority, "yellow");

  assert.ok(action(data, "dotenv"));
  assert.ok(action(data, "TypeScript"));
});

test("New unreviewed version invalidates the plan", () => {
  const data = report();

  data.packages.find(p => p.package === "dotenv")
    .latest = "19.0.0";

  assert.ok(action(data, "Major-updates"));
});

test("Changed Vision version invalidates the joint plan", () => {
  const data = report();

  data.packages.find(p => p.package === "@sanity/vision")
    .latest = "7.2.0";

  const risk = assess(data);

  assert.equal(risk.assessments.find(
    p => p.package === "sanity"
  ).backlog, true);
});

test("Expired plan returns to active major review", () => {
  const later = Date.parse("2027-02-01T10:00:00Z");
  const data = report(later);

  assert.ok(action(data, "Major-updates", later));
});

test("New security information overrides a package plan", () => {
  const data = report();

  data.audits[0].counts.total = 1;
  data.audits[0].counts.high = 1;

  const risk = assess(data);

  assert.equal(risk.priority, "red");
  assert.equal(risk.assessments.find(
    p => p.package === "@types/node"
  ).backlog, true);

  assert.ok(action(data, "Website - beveiliging"));
});

test("Incomplete measurement cannot authorize a hold", () => {
  const data = report();
  data.audits.pop();

  const risk = assess(data);

  assert.equal(risk.incomplete, true);
  assert.equal(risk.assessments.find(
    p => p.package === "@types/node"
  ).backlog, true);
});

test("Unrelated package update preserves planned fingerprint", () => {
  const first = report();
  const second = report();

  second.packages.find(p => p.package === "lighthouse")
    .latest = "13.10.0";

  assert.equal(
    action(first, "dotenv").fingerprint,
    action(second, "dotenv").fingerprint
  );
});

test("Relevant version change requires new review", () => {
  const data = report();
  const before = action(data, "dotenv");

  data.packages.find(p => p.package === "dotenv")
    .latest = "19.0.0";

  const after = action(data, "Major-updates");

  assert.ok(before);
  assert.ok(after);
  assert.notEqual(before.action_key, after.action_key);
});

test("No policy masks an urgent security risk", () => {
  const data = report();

  data.audits[1].counts.total = 1;
  data.audits[1].counts.critical = 1;

  assert.equal(assess(data).priority, "red");
  assert.ok(action(data, "Studio - beveiliging"));
});

test("Action keys are unique and conform to RPC contract", () => {
  const data = report();
  assess(data);
  const actions = buildActions(data);

  assert.equal(
    new Set(actions.map(a => a.action_key)).size,
    actions.length
  );

  for (const item of actions) {
    assert.match(item.action_key, /^[a-f0-9]{64}$/);
    assert.match(item.fingerprint, /^[a-f0-9]{64}$/);
    assert.ok(
      ["yellow", "orange", "red", "unknown"]
        .includes(item.priority)
    );
  }
});

function januaryReport(time = Date.parse("2027-01-02T07:29:14Z")) {
  const data = report(time);
  data.packages = [
    ["Website", "@types/node", "24.19.5", "26.6.12"],
    ["Website", "dotenv", "18.0.10", "18.0.10"],
    ["Studio", "sanity", "7.1.0", "7.1.0"],
    ["Studio", "@sanity/vision", "7.1.0", "7.1.0"],
    ["Studio", "@sanity/eslint-config-studio", "7.0.0", "7.0.0"],
    ["Studio", "eslint", "10.17.0", "10.17.0"],
    ["Studio", "typescript", "6.0.3", "7.1.2"],
    ["Website", "lighthouse", "13.9.1", "13.9.1"]
  ].map(([area, packageName, current, latest]) => ({
    area, package: packageName, current, latest
  }));
  return data;
}

function januaryAssessment(data) {
  const risk = assess(data, Date.parse(data.checkedAt));
  return risk.assessments.find(item => item.package === "typescript");
}

test("Approved January TypeScript hold removes duplicate backlog actions", () => {
  const data = januaryReport();
  const item = januaryAssessment(data);
  assert.equal(item.disposition, "compatible-hold");
  assert.equal(item.recommended, "6.0.3");
  assert.equal(item.reviewBefore, "2027-03-31");
  assert.equal(item.backlog, false);
  assert.equal(data.risk.availableMajorCount, 2);
  assert.equal(data.risk.updateCount, 0);
  assert.equal(data.risk.majorCount, 0);
  assert.equal(data.risk.priority, "green");
  assert.equal(buildActions(data).length, 0);
});

test("Changed TypeScript release reopens compatibility assessment", () => {
  const data = januaryReport();
  data.packages.find(p => p.package === "typescript").latest = "7.1.3";
  assert.equal(januaryAssessment(data).backlog, true);
});

test("Changed linting dependency invalidates TypeScript hold", () => {
  for (const name of ["sanity", "@sanity/eslint-config-studio", "eslint"]) {
    const data = januaryReport();
    data.packages.find(p => p.package === name).latest = "99.0.0";
    assert.equal(januaryAssessment(data).backlog, true);
  }
});

test("Missing linting dependency cannot authorize TypeScript hold", () => {
  const data = januaryReport();
  data.packages = data.packages.filter(p => p.package !== "eslint");
  assert.equal(januaryAssessment(data).backlog, true);
});

test("TypeScript hold expires after the approved review date", () => {
  const data = januaryReport(Date.parse("2027-04-01T00:00:00Z"));
  assert.equal(januaryAssessment(data).backlog, true);
});

test("Security findings take precedence over TypeScript hold", () => {
  const data = januaryReport();
  data.audits[1].counts.total = 1;
  data.audits[1].counts.high = 1;
  assert.equal(januaryAssessment(data).backlog, true);
  assert.equal(data.risk.priority, "red");
});

test("Incomplete or stale measurement does not authorize TypeScript hold", () => {
  const data = januaryReport();
  data.audits.pop();
  assert.equal(januaryAssessment(data).backlog, true);
  const stale = januaryReport();
  const item = assess(stale, Date.parse(stale.checkedAt) + 37 * 3600000)
    .assessments.find(p => p.package === "typescript");
  assert.equal(item.backlog, true);
});

test("Changed runtime invalidates the January TypeScript hold", () => {
  const data = januaryReport();
  data.runtimeMajor = 26;
  assert.equal(januaryAssessment(data).backlog, true);
});
