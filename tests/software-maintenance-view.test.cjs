"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const view = require(
  "../admin/software-maintenance-view.js"
);

function advisory(id) {
  return {
    url: "https://github.com/advisories/" + id,
    severity: "moderate",
    title: id
  };
}

function audit() {
  const advisories = [
    "GHSA-9j36-46c5-8qff",
    "GHSA-2xp8-p559-r942",
    "GHSA-4x64-245j-54h4"
  ].map(advisory);

  return [{
    area: "Studio",
    status: "measured",
    counts: {
      total: 10,
      moderate: 10,
      high: 0,
      critical: 0
    },
    vulnerabilities: [{
      package: "css-what",
      severity: "moderate",
      advisories
    }, {
      package: "css-select",
      severity: "moderate",
      advisories
    }]
  }];
}

test("Stoplicht onderscheidt bronclassificaties", () => {
  assert.equal(view.severityLevel("low"), "green");
  assert.equal(view.severityLevel("moderate"), "yellow");
  assert.equal(view.severityLevel("high"), "orange");
  assert.equal(view.severityLevel("critical"), "red");
  assert.equal(view.severityLevel(undefined), "unknown");
});

test("Drie advisories worden niet zes meldingen", () => {
  const result = view.securityRows(audit());

  assert.equal(result.uniqueCount, 3);
  assert.equal(result.rows.length, 3);
});

test("Bekende kwetsbaarheden hebben concrete gevolgen", () => {
  const result = view.securityRows(audit());

  for (const row of result.rows) {
    assert.match(row.description, /CVE-2026-/);
    assert.match(row.action, /8\.1\.0/);
    assert.equal(row.level, "yellow");
  }
});

test("Onbekende kwetsbaarheid krijgt geen verzonnen impact", () => {
  const result = view.securityRows([{
    area: "Website",
    status: "measured",
    vulnerabilities: [{
      package: "example",
      severity: "moderate",
      advisories: [{
        source: 12345,
        title: "Nieuwe melding",
        severity: "moderate"
      }]
    }]
  }]);

  assert.match(
    result.rows[0].impact,
    /nog niet vastgesteld/
  );
});

test("Mislukte audit wordt niet groen", () => {
  const result = view.securityRows([{
    area: "Studio",
    status: "unavailable"
  }]);

  assert.equal(result.rows[0].level, "unknown");
});

test("Tien afgeleide meldingen worden gegroepeerd", () => {
  const signals = Array.from({ length: 10 }, (_, i) => ({
    code: "fix-risk-Studio-package-" + i,
    level: "orange",
    category: "Updaterisico"
  }));

  const rows = view.riskRows({
    signals,
    updateCount: 0
  }, audit());

  assert.equal(
    rows.filter(
      row => row.subject === "Studio - beveiliging"
    ).length,
    1
  );
});

test("Cumulatie geeft een hoger beheersignaal", () => {
  const rows = view.riskRows({
    signals: [
      {
        code: "audit-Studio",
        level: "yellow"
      },
      {
        code: "combined-advisories-css-what",
        level: "orange"
      }
    ]
  }, audit());

  assert.ok(rows.some(row =>
    row.level === "orange" &&
    row.subject === "Gecombineerd beveiligingsrisico"
  ));
});

test("Herhaalde achterstandssignalen worden samengevoegd", () => {
  const rows = view.riskRows({
    updateCount: 14,
    signals: [
      { code: "regular-updates", level: "yellow" },
      { code: "total-backlog", level: "orange" },
      { code: "area-backlog-Studio", level: "orange" }
    ]
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].level, "orange");
  assert.match(rows[0].finding, /14/);
});

test("Hoge beveiligingsmelding behoudt urgente beoordeling", () => {
  const data = audit();

  data[0].counts.high = 1;

  const rows = view.riskRows({
    signals: [{
      code: "severe-Studio",
      level: "red"
    }]
  }, data);

  assert.ok(rows.some(row => row.level === "red"));
});

test("Ontbrekende beoordeling wordt zichtbaar gemaakt", () => {
  assert.equal(
    view.riskRows(null)[0].level,
    "unknown"
  );
});


test("Concrete onderhoudsdeadline blijft gelijk", () => {
  const view = require("../admin/software-maintenance-view.js");
  const assert = require("node:assert/strict");

  const action = {
    priority: "orange",
    assessment_due_at: "2027-01-09T07:00:00Z"
  };

  const first = view.formatAssessmentDeadline(
    action, Date.parse("2027-01-02T07:00:00Z")
  );

  const second = view.formatAssessmentDeadline(
    action, Date.parse("2027-01-03T07:00:00Z")
  );

  assert.match(first, /7 dagen/);
  assert.match(second, /6 dagen/);
  assert.equal(first.split(" | ")[0], second.split(" | ")[0]);
});

test("Verlopen onderhoudsdeadline is zichtbaar", () => {
  const view = require("../admin/software-maintenance-view.js");
  const assert = require("node:assert/strict");

  assert.match(view.formatAssessmentDeadline({
    priority: "orange",
    assessment_due_at: "2027-01-09T07:00:00Z"
  }, Date.parse("2027-01-10T07:00:00Z")), /overschreden/);
});

test("Ontbrekende deadline wordt niet verzonnen", () => {
  const view = require("../admin/software-maintenance-view.js");
  const assert = require("node:assert/strict");

  assert.match(
    view.formatAssessmentDeadline({ priority: "red" }),
    /onbekend/
  );
});

test("Specifieke TypeScript-beleidsdatum blijft behouden", () => {
  const view = require("../admin/software-maintenance-view.js");
  const assert = require("node:assert/strict");

  assert.equal(view.formatAssessmentDeadline({
    priority: "yellow",
    recommendation: "Herbeoordelen uiterlijk 2027-03-31."
  }, Date.parse("2027-01-02T07:00:00Z")), "");
});

test("Onbekend risico krijgt geen verzonnen termijn", () => {
  const view = require("../admin/software-maintenance-view.js");
  const assert = require("node:assert/strict");

  assert.match(
    view.formatAssessmentDeadline({ priority: "unknown" }),
    /Gegevens aanvullen/
  );
});