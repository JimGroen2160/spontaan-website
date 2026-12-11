"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const {
  buildActions,
  completeMeasurement
} = require("../scripts/maintenance-actions.cjs");

const {
  alertState
} = require("../scripts/software-maintenance-alert.cjs");

const migration = fs.readFileSync(
  "supabase/migrations/20261211170000_maintenance_actions.sql",
  "utf8"
);

function report() {
  return {
    checkedAt: new Date().toISOString(),
    packages: [{
      area: "Website",
      package: "example",
      current: "1.0.0",
      latest: "1.1.0"
    }],
    audits: ["Website","Studio"].map(area => ({
      area,
      status: "measured",
      counts: { total: 0 },
      vulnerabilities: []
    })),
    risk: {
      incomplete: false,
      stale: false,
      priority: "yellow",
      updateCount: 1,
      signals: [{
        code: "regular-updates",
        level: "yellow"
      }]
    }
  };
}

test("Actieidentiteit blijft gelijk bij ongewijzigde meting", () => {
  const first = buildActions(report());
  const second = buildActions(report());

  assert.equal(first[0].action_key, second[0].action_key);
  assert.equal(first[0].fingerprint, second[0].fingerprint);
});

test("Veranderd pakket verandert bewijsv fingerprint", () => {
  const before = report();
  const after = report();

  after.packages[0].latest = "2.0.0";

  assert.equal(
    buildActions(before)[0].action_key,
    buildActions(after)[0].action_key
  );

  assert.notEqual(
    buildActions(before)[0].fingerprint,
    buildActions(after)[0].fingerprint
  );
});

test("Volledige meting wordt herkend", () => {
  assert.equal(completeMeasurement(report()), true);
});

test("Onvolledige meting kan niet automatisch afsluiten", () => {
  const data = report();

  data.audits[0].status = "unavailable";

  assert.equal(completeMeasurement(data), false);
  assert.match(migration, /if p_complete then/i);
});

test("Afhandeling vereist server-side adminrol", () => {
  assert.match(
    migration,
    /public\.is_current_user_admin\(\) is not true/
  );

  assert.doesNotMatch(
    migration,
    /where id = auth\.uid\(\)/
  );
});

test("Gebruiker kan niet handmatig opgelost verklaren", () => {
  assert.match(
    migration,
    /p_status not in \(\s*'open','in_progress','deferred','not_applicable'/
  );
});

test("Gewijzigd risico heropent afgehandelde actie", () => {
  assert.match(
    migration,
    /v_previous\.fingerprint <>/
  );

  assert.match(migration, /'reopened'/);
});

test("Kritieke en onbekende risico's worden niet onderdrukt", () => {
  assert.match(
    migration,
    /v_action\.priority in \('red','unknown'\)/
  );
});

test("Historie legt besluiten en herstel vast", () => {
  assert.match(migration, /'reviewed', auth\.uid\(\)/);
  assert.match(migration, /v_key, 'resolved'/);
});

test("Lege actuele actielijst sluit signalering", () => {
  const data = report();

  data.openActions = [];

  const state = alertState(data);

  assert.equal(state.active, false);
  assert.equal(state.priority, "green");
});

test("Openstaande actie houdt signalering actief", () => {
  const data = report();

  data.openActions = [{
    code: "example",
    level: "orange",
    reason: "fingerprint"
  }];

  assert.equal(alertState(data).active, true);
  assert.equal(alertState(data).priority, "orange");
});

test("Meetfout blijft actief ondanks lege actielijst", () => {
  const data = report();

  data.openActions = [];

  assert.equal(alertState(data, true).active, true);
});

test("Afzonderlijke historie wordt niet in actuele tabel geladen", () => {
  const html = fs.readFileSync(
    "admin/rapportage.html", "utf8"
  );

  assert.match(html, /onderhoudshistorie\.html/);
  assert.doesNotMatch(html, /id="maintenance-history"/);
});
