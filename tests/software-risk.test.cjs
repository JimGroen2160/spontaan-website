"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { assessRisk } =
  require("../scripts/software-risk.cjs");

const { alertState } =
  require("../scripts/software-maintenance-alert.cjs");

const now = Date.parse("2026-12-11T12:00:00Z");

function report() {
  return {
    checkedAt: new Date(now).toISOString(),
    packages: [{
      area: "Website",
      package: "example",
      current: "1.0.0",
      latest: "1.0.0"
    }],
    audits: ["Website", "Studio"].map(area => ({
      area,
      status: "measured",
      counts: {
        total: 0,
        low: 0,
        moderate: 0,
        high: 0,
        critical: 0
      },
      vulnerabilities: []
    }))
  };
}

test("Actuele software zonder meldingen is groen", () => {
  assert.equal(assessRisk(report(), now).priority, "green");
});

test("Een reguliere update is geel", () => {
  const data = report();
  data.packages[0].latest = "1.1.0";

  assert.equal(assessRisk(data, now).priority, "yellow");
});

test("Major-update signaleert mogelijke negatieve impact", () => {
  const data = report();
  data.packages[0].latest = "2.0.0";

  const risk = assessRisk(data, now);

  assert.equal(risk.priority, "orange");

  assert.ok(risk.signals.some(
    s => s.category === "Updaterisico"
  ));
});

test("Meerdere reguliere updates verhogen prioriteit", () => {
  const data = report();

  data.packages = Array.from({ length: 8 }, (_, i) => ({
    area: i < 4 ? "Website" : "Studio",
    package: "package-" + i,
    current: "1.0.0",
    latest: "1.1.0"
  }));

  const risk = assessRisk(data, now);

  assert.equal(risk.priority, "orange");

  assert.ok(risk.signals.some(
    s => s.code === "total-backlog"
  ));
});

test("Samenhangende updates geven afhankelijkheidssignaal", () => {
  const data = report();

  data.packages = [
    "sanity", "@sanity/vision", "styled-components"
  ].map(name => ({
    area: "Studio",
    package: name,
    current: "6.0.0",
    latest: "6.1.0"
  }));

  const risk = assessRisk(data, now);

  assert.ok(risk.signals.some(
    s => s.category === "Afhankelijkheidsrisico"
  ));
});

test("Drie medium-meldingen geven gecombineerde waarschuwing", () => {
  const data = report();

  data.audits[1].counts.moderate = 3;
  data.audits[1].counts.total = 3;

  data.audits[1].vulnerabilities = [{
    package: "css-what",
    severity: "moderate",
    advisories: [1, 2, 3].map(id => ({
      source: id,
      severity: "moderate",
      title: "Testmelding " + id
    }))
  }];

  const risk = assessRisk(data, now);

  assert.equal(risk.priority, "orange");
  assert.equal(risk.advisoryCount, 3);

  assert.ok(risk.signals.some(
    s => s.code === "combined-advisories-css-what"
  ));
});

test("Dubbele advisories worden niet dubbel geteld", () => {
  const data = report();

  data.audits[1].vulnerabilities = [
    "package-a", "package-b", "package-c"
  ].map(name => ({
    package: name,
    severity: "moderate",
    advisories: [{
      source: 123,
      severity: "moderate",
      title: "Dezelfde melding"
    }]
  }));

  assert.equal(
    assessRisk(data, now).advisoryCount,
    1
  );
});

test("Hoge kwetsbaarheid geeft rood signaal", () => {
  const data = report();

  data.audits[0].counts.high = 1;
  data.audits[0].counts.total = 1;

  assert.equal(assessRisk(data, now).priority, "red");
});

test("Ontbrekende audit wordt niet groen", () => {
  const data = report();
  data.audits.pop();

  assert.equal(assessRisk(data, now).priority, "unknown");
});

test("Verouderde gegevens worden niet groen", () => {
  assert.equal(
    assessRisk(report(), now + 40 * 3600000).priority,
    "unknown"
  );
});

test("Onzekerheid onderdrukt een rood signaal niet", () => {
  const data = report();
  data.audits[0].counts.high = 1;
  data.audits[0].counts.total = 1;

  const risk = assessRisk(data, now + 40 * 3600000);

  assert.equal(risk.priority, "red");
  assert.equal(risk.stale, true);
});

test("Ongewijzigde risicosituatie heeft dezelfde fingerprint", () => {
  const first = report();
  first.packages[0].latest = "2.0.0";
  first.risk = assessRisk(first, now);

  const second = structuredClone(first);
  second.checkedAt = new Date(now + 60000).toISOString();

  assert.equal(
    alertState(first).fingerprint,
    alertState(second).fingerprint
  );
});

test("Nieuwe beveiligingsmelding verandert signalering", () => {
  const first = report();
  first.risk = assessRisk(first, now);

  const second = structuredClone(first);

  second.audits[0].counts.moderate = 1;
  second.audits[0].counts.total = 1;

  second.audits[0].vulnerabilities = [{
    package: "example",
    severity: "moderate",
    advisories: [{ source: 123, severity: "moderate" }]
  }];

  second.risk = assessRisk(second, now);

  assert.equal(alertState(second).active, true);

  assert.notEqual(
    alertState(first).fingerprint,
    alertState(second).fingerprint
  );
});

test("Mislukte workflow levert actief signaal", () => {
  assert.equal(alertState(null, true).active, true);
});

test("Normale situatie levert geen actief signaal", () => {
  const data = report();
  data.risk = assessRisk(data, now);

  assert.equal(alertState(data).active, false);
});
