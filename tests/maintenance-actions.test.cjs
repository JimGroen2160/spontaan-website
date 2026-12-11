"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

const migration = fs.readFileSync(
  path.join(
    root,
    "supabase/migrations/20261211170000_maintenance_actions.sql"
  ),
  "utf8"
);

const history = fs.readFileSync(
  path.join(root, "admin/onderhoudshistorie.js"),
  "utf8"
);

test("Afhandelingstabellen hebben row-level security", () => {
  assert.match(
    migration,
    /maintenance_actions\s+enable row level security/i
  );

  assert.match(
    migration,
    /maintenance_action_history\s+enable row level security/i
  );
});

test("Directe tabeltoegang is ingetrokken", () => {
  assert.match(
    migration,
    /revoke all on[\s\S]+from public, anon, authenticated/i
  );
});

test("Historie vereist server-side managerautorisatie", () => {
  const count = (
    migration.match(
      /public\.is_current_user_manager\(\) is not true/g
    ) || []
  ).length;

  assert.equal(count, 4);
});

test("Historie is begrensd tot twintig records", () => {
  assert.match(migration, /limit 20 offset p_offset/i);
  assert.match(history, /const pageSize = 20/);
});

test("Opgeloste actie vereist verificatiedatum", () => {
  assert.match(
    migration,
    /status <> 'resolved'\s+or verified_at is not null/
  );
});

test("Uitstel vereist onderbouwing en datum", () => {
  assert.match(
    migration,
    /status <> 'deferred'[\s\S]+review_after is not null[\s\S]+rationale is not null/
  );
});

test("Verlopen uitstel blijft zichtbaar in actielijst", () => {
  assert.match(
    migration,
    /a\.review_after <= now\(\)/
  );
});

test("Historie gebruikt veilige tekstweergave", () => {
  assert.match(history, /\.textContent/);
  assert.doesNotMatch(history, /\.innerHTML\s*=/);
});

test("Historie controleert actieve beheerdersrollen", () => {
  assert.match(history, /profile\?\.status !== "active"/);

  assert.match(
    history,
    /\["admin", "contentmanager"\]/
  );
});
